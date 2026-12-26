import base64
import hashlib
import hmac
import io
import os
import time
import zipfile
from typing import List, Optional

import defusedxml.ElementTree as ET
from pypdf import PdfReader
from fastapi import FastAPI, Header, HTTPException, Request
from pydantic import BaseModel, Field

app = FastAPI(title="SopiSkill Internal AI Service", version="0.1.0")

MAX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024  # 25 MB zip-bomb guard
MAX_SKEW_SECONDS = 60


def verify_hmac(
    method: str,
    path: str,
    body: bytes,
    timestamp: Optional[str],
    signature: Optional[str],
) -> None:
    secret = os.getenv("AI_SERVICE_HMAC_SECRET", "sopiskill-internal-dev-secret")
    if not timestamp or not signature:
        raise HTTPException(status_code=401, detail="Missing HMAC headers")
    try:
        ts = int(timestamp)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid timestamp") from exc
    if abs(int(time.time()) - ts) > MAX_SKEW_SECONDS:
        raise HTTPException(status_code=401, detail="Timestamp expired")

    body_sha256 = hashlib.sha256(body).hexdigest()
    canonical = f"{timestamp}\n{method.upper()}\n{path}\n{body_sha256}".encode("utf-8")
    expected = hmac.new(
        secret.encode("utf-8"),
        canonical,
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected, signature):
        raise HTTPException(status_code=401, detail="Invalid HMAC signature")


class ExtractRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=255)
    content_base64: str = Field(..., min_length=1)


class EmbedRequest(BaseModel):
    texts: List[str] = Field(..., min_length=1, max_length=64)
    dim: int = Field(default=384, ge=64, le=1536)


def _extract_docx_safe(raw: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        total_size = sum(info.file_size for info in zf.infolist())
        if total_size > MAX_UNCOMPRESSED_BYTES:
            raise HTTPException(status_code=400, detail="Uncompressed size exceeds 25MB limit")
        if "word/document.xml" not in zf.namelist():
            raise HTTPException(status_code=400, detail="Invalid DOCX: missing word/document.xml")
        xml_bytes = zf.read("word/document.xml")
    root = ET.fromstring(xml_bytes)
    paragraphs = []
    for p in root.iter():
        if p.tag.endswith("}p"):
            parts = [el.text for el in p.iter() if el.tag.endswith("}t") and el.text]
            line = "".join(parts).strip()
            if line:
                paragraphs.append(line)
    return "\n".join(paragraphs).strip()


def _hashing_embed(text: str, dim: int) -> List[float]:
    vec = [0.0] * dim
    for token in text.lower().split():
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "big") % dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign
    norm = sum(v * v for v in vec) ** 0.5
    if norm > 0:
        vec = [round(v / norm, 6) for v in vec]
    return vec


@app.get("/health")
def health():
    return {
        "status": "ok",
        "embedding_provider": os.getenv("EMBEDDING_PROVIDER", "hashing"),
    }


@app.post("/extract")
async def extract(
    request: Request,
    x_internal_timestamp: Optional[str] = Header(default=None),
    x_internal_signature: Optional[str] = Header(default=None),
):
    raw_body = await request.body()
    verify_hmac(request.method, request.url.path, raw_body, x_internal_timestamp, x_internal_signature)
    payload = ExtractRequest.model_validate_json(raw_body)
    raw = base64.b64decode(payload.content_base64)
    if len(raw) > MAX_UNCOMPRESSED_BYTES:
        raise HTTPException(status_code=400, detail="File exceeds 25MB limit")

    lower = payload.filename.lower()
    if lower.endswith(".md") or lower.endswith(".txt"):
        text = raw.decode("utf-8", errors="replace").strip()
    elif lower.endswith(".docx"):
        text = _extract_docx_safe(raw)
    elif lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(raw))
        text = "\n\n".join((page.extract_text() or "").strip() for page in reader.pages).strip()
    else:
        raise HTTPException(status_code=400, detail="Unsupported file format")

    return {"filename": payload.filename, "text": text, "char_count": len(text)}


@app.post("/embed")
async def embed(
    request: Request,
    x_internal_timestamp: Optional[str] = Header(default=None),
    x_internal_signature: Optional[str] = Header(default=None),
):
    raw_body = await request.body()
    verify_hmac(request.method, request.url.path, raw_body, x_internal_timestamp, x_internal_signature)
    payload = EmbedRequest.model_validate_json(raw_body)
    embeddings = [_hashing_embed(t, payload.dim) for t in payload.texts]
    return {"provider": "hashing", "dim": payload.dim, "embeddings": embeddings}

