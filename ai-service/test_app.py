import base64
import hashlib
import hmac
import json
import os
import time
from fastapi.testclient import TestClient
from app import app

client = TestClient(app)


def sign(method: str, path: str, body_bytes: bytes, ts: int | None = None):
    timestamp = str(ts if ts is not None else int(time.time()))
    secret = os.getenv("AI_SERVICE_HMAC_SECRET", "sopiskill-internal-dev-secret")
    body_sha = hashlib.sha256(body_bytes).hexdigest()
    canonical = f"{timestamp}\n{method.upper()}\n{path}\n{body_sha}".encode("utf-8")
    sig = hmac.new(
        secret.encode("utf-8"),
        canonical,
        hashlib.sha256,
    ).hexdigest()
    return {"X-Internal-Timestamp": timestamp, "X-Internal-Signature": sig}


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_hmac_rejects_missing_or_expired():
    body = json.dumps({"texts": ["hello"], "dim": 64}).encode()
    assert client.post("/embed", content=body).status_code == 401
    expired = sign("POST", "/embed", body, ts=int(time.time()) - 120)
    assert client.post("/embed", content=body, headers=expired).status_code == 401


def test_extract_and_embed_hashing():
    raw_b64 = base64.b64encode(b"# Linked List\nNode has data and next.").decode()
    ext_body = json.dumps({"filename": "notes.md", "content_base64": raw_b64}).encode()
    res_ext = client.post("/extract", content=ext_body, headers=sign("POST", "/extract", ext_body))
    assert res_ext.status_code == 200
    assert "Linked List" in res_ext.json()["text"]

    emb_body = json.dumps({"texts": ["linked list node"], "dim": 64}).encode()
    res_emb = client.post("/embed", content=emb_body, headers=sign("POST", "/embed", emb_body))
    assert res_emb.status_code == 200
    assert len(res_emb.json()["embeddings"][0]) == 64

