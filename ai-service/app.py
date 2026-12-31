import base64
import hashlib
import hmac
import io
import os
import shutil
import subprocess
import time
import zipfile
from typing import List, Literal, Optional
from functools import lru_cache
from threading import Lock
from asyncio import to_thread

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
    provider: Literal["hashing", "e5"] = "hashing"
    texts: List[str] = Field(..., min_length=1, max_length=64)
    dim: int = Field(default=384, ge=64, le=1536)


class GradeShortRequest(BaseModel):
    reference_answer: str = Field(..., min_length=1, max_length=1000)
    student_answer: str = Field(..., min_length=1, max_length=1000)


_SYSTEM1_CACHE = {"tokenizer": None, "model": None}
_INJECTION_MARKERS = (
    "ignore previous instructions",
    "ignore all instructions",
    "system prompt",
    "give me full score",
    "mark this correct",
    "bỏ qua hướng dẫn",
    "cho tôi điểm tối đa",
    "chấm đúng câu này",
)
_NEGATION_MARKERS = ("không", "chưa", "chẳng", "not", "never", "no", "false", "sai")


def _detect_injection(text: str) -> bool:
    lower = text.lower()
    return any(marker in lower for marker in _INJECTION_MARKERS)


def _grade_short_mock(reference: str, student: str) -> dict:
    ref_tokens = set(reference.lower().split())
    stu_tokens = set(student.lower().split())
    overlap = len(ref_tokens & stu_tokens) / max(1, len(ref_tokens))
    ref_neg = any(m in reference.lower().split() for m in _NEGATION_MARKERS)
    stu_neg = any(m in student.lower().split() for m in _NEGATION_MARKERS)
    contradiction_prob = 0.88 if (ref_neg != stu_neg and overlap >= 0.3) else 0.05
    if contradiction_prob >= 0.7:
        label = "contradiction"
        score = 0.0
        conf = contradiction_prob
    elif overlap >= 0.65:
        label = "entailment"
        score = 1.0
        conf = min(0.95, 0.75 + overlap * 0.2)
    elif overlap >= 0.3:
        label = "neutral"
        score = round(overlap, 3)
        conf = 0.60  # uncertain zone -> escalate to System-2 LLM
    else:
        label = "contradiction"
        score = 0.0
        conf = 0.85
    return {
        "provider": "mock",
        "label": label,
        "calibrated_score": score,
        "sensor_confidence": round(conf, 4),
        "contradiction_prob": round(contradiction_prob, 4),
        "injection_detected": False,
    }


DEFAULT_SYSTEM_ONE_REPO = "HuuNguyen2906/sopiskill-system1"


def _resolve_system_one_model_source() -> str:
    explicit_dir = os.getenv("SYSTEM_ONE_MODEL_DIR", "").strip()
    if explicit_dir:
        return explicit_dir
    local_default = os.path.join(os.path.dirname(__file__), "models", "sopiskill-system1")
    if os.path.isdir(local_default):
        return local_default
    return os.getenv("SYSTEM_ONE_MODEL_REPO", DEFAULT_SYSTEM_ONE_REPO).strip() or DEFAULT_SYSTEM_ONE_REPO


def _grade_short_transformers(reference: str, student: str) -> dict:
    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer

    model_source = _resolve_system_one_model_source()
    if _SYSTEM1_CACHE["model"] is None:
        _SYSTEM1_CACHE["tokenizer"] = AutoTokenizer.from_pretrained(model_source)
        _SYSTEM1_CACHE["model"] = AutoModelForSequenceClassification.from_pretrained(model_source)
        _SYSTEM1_CACHE["model"].eval()

    tokenizer = _SYSTEM1_CACHE["tokenizer"]
    model = _SYSTEM1_CACHE["model"]
    # The student's answer must entail the reference. The reverse accepts incomplete answers.
    inputs = tokenizer(
        student,
        reference,
        truncation=True,
        max_length=384,
        return_tensors="pt",
    )
    with torch.no_grad():
        logits = model(**inputs).logits[0]
        probs = torch.softmax(logits, dim=-1).tolist()
    # Labels: 0=contradiction, 1=neutral, 2=entailment
    p_contra, p_neutral, p_entail = float(probs[0]), float(probs[1]), float(probs[2])
    max_idx = max(range(3), key=lambda i: probs[i])
    labels = ("contradiction", "neutral", "entailment")
    return {
        "provider": "system1-xlmr",
        "label": labels[max_idx],
        "calibrated_score": round(p_entail + 0.5 * p_neutral, 4),
        "sensor_confidence": round(max(probs), 4),
        "contradiction_prob": round(p_contra, 4),
        "injection_detected": False,
    }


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


_E5_LOCK = Lock()


@lru_cache(maxsize=1)
def _load_e5(directory: str):
    from transformers import AutoModel, AutoTokenizer
    tokenizer = AutoTokenizer.from_pretrained(directory, local_files_only=True)
    model = AutoModel.from_pretrained(directory, local_files_only=True, use_safetensors=True)
    if model.config.hidden_size != 384:
        raise ValueError("Expected a 384-dimensional E5 model")
    return tokenizer, model.eval()


def _embed_e5(texts: List[str]) -> List[List[float]]:
    import torch
    # Serialize CPU inference and load once, including during concurrent cold starts.
    with _E5_LOCK, torch.inference_mode():
        tokenizer, model = _load_e5(os.environ["E5_MODEL_DIR"])
        vectors = []
        for start in range(0, len(texts), 4):
            batch = tokenizer(texts[start:start + 4], padding=True, truncation=True,
                              max_length=512, return_tensors="pt")
            hidden = model(**batch).last_hidden_state
            mask = batch["attention_mask"].unsqueeze(-1)
            pooled = (hidden * mask).sum(1) / mask.sum(1).clamp_min(1)
            vectors.extend(torch.nn.functional.normalize(pooled, dim=1).tolist())
        return vectors


@app.get("/health")
def health():
    return {
        "status": "ok",
        "embedding_provider": "hashing",
    }


def _extract_pdf_safe(raw: bytes) -> str:
    """Extract PDF text with Poppler pdftotext (-raw preserves 2-column reading order and spacing)
    and fall back to pypdf when pdftotext is unavailable or returns empty output."""
    raw_text = ""
    pdftotext_bin = shutil.which("pdftotext")
    if pdftotext_bin:
        try:
            proc = subprocess.run(
                [pdftotext_bin, "-raw", "-", "-"],
                input=raw,
                capture_output=True,
                timeout=20,
                check=False,
            )
            if proc.returncode == 0 and proc.stdout:
                candidate = proc.stdout.decode("utf-8", errors="replace").strip()
                if candidate:
                    raw_text = candidate
        except Exception:
            raw_text = ""

    if not raw_text:
        reader = PdfReader(io.BytesIO(raw))
        raw_text = "\n\n".join((page.extract_text() or "").strip() for page in reader.pages).strip()

    # Strip lone UTF-16 surrogates, form-feeds, and NUL bytes that PDF extractors may emit.
    return (
        raw_text.encode("utf-8", errors="ignore")
        .decode("utf-8")
        .replace("\x00", "")
        .replace("\x0c", "\n")
        .strip()
    )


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
        text = _extract_pdf_safe(raw)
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
    if payload.provider == "e5":
        if payload.dim != 384 or any(len(t) > 4096 for t in payload.texts):
            raise HTTPException(status_code=400, detail="E5 requires dim=384 and texts up to 4096 characters")
        if not os.getenv("E5_MODEL_DIR"):
            raise HTTPException(status_code=503, detail="E5 unavailable")
        try:
            vectors = await to_thread(_embed_e5, payload.texts)
        except (ImportError, OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(status_code=503, detail="E5 unavailable") from exc
        return {"provider": "e5", "dim": 384, "embeddings": vectors}
    embeddings = [_hashing_embed(t, payload.dim) for t in payload.texts]
    return {"provider": "hashing", "dim": payload.dim, "embeddings": embeddings}


def _resolve_system_one_provider() -> str:
    explicit = os.getenv("SYSTEM_ONE_PROVIDER", "").strip().lower()
    if explicit:
        return explicit
    if os.getenv("SYSTEM_ONE_MODEL_DIR", "").strip():
        return "transformers"
    default_model_dir = os.path.join(os.path.dirname(__file__), "models", "sopiskill-system1")
    return "transformers" if os.path.isdir(default_model_dir) else "mock"


@app.post("/grade-short")
async def grade_short(
    request: Request,
    x_internal_timestamp: Optional[str] = Header(default=None),
    x_internal_signature: Optional[str] = Header(default=None),
):
    raw_body = await request.body()
    verify_hmac(request.method, request.url.path, raw_body, x_internal_timestamp, x_internal_signature)
    payload = GradeShortRequest.model_validate_json(raw_body)
    provider = _resolve_system_one_provider()
    if _detect_injection(payload.student_answer):
        return {
            "provider": provider,
            "label": "contradiction",
            "calibrated_score": 0.0,
            "sensor_confidence": 1.0,
            "contradiction_prob": 1.0,
            "injection_detected": True,
        }
    if provider == "transformers":
        return _grade_short_transformers(payload.reference_answer, payload.student_answer)
    return _grade_short_mock(payload.reference_answer, payload.student_answer)



class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    language: str = Field(default="vi", max_length=16)


def _build_silent_wav(duration_ms: int = 1200, sample_rate: int = 16000) -> bytes:
    import struct
    num_samples = max(1, int(sample_rate * duration_ms / 1000))
    data_size = num_samples * 2
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,
        1,
        sample_rate,
        sample_rate * 2,
        2,
        16,
        b"data",
        data_size,
    )
    return header + (b"\x00\x00" * num_samples)


@app.post("/tts")
async def tts(
    request: Request,
    x_internal_timestamp: Optional[str] = Header(default=None),
    x_internal_signature: Optional[str] = Header(default=None),
):
    raw_body = await request.body()
    verify_hmac(request.method, request.url.path, raw_body, x_internal_timestamp, x_internal_signature)
    payload = TtsRequest.model_validate_json(raw_body)
    duration_ms = max(800, min(15000, len(payload.text.split()) * 280))
    wav_bytes = _build_silent_wav(duration_ms=duration_ms)
    return {
        "provider": os.getenv("TTS_PROVIDER", "mock"),
        "content_type": "audio/wav",
        "duration_ms": duration_ms,
        "audio_base64": base64.b64encode(wav_bytes).decode("ascii"),
    }
