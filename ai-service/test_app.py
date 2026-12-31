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



def test_local_grading_semantics():
    import pytest
    if os.getenv("SYSTEM_ONE_PROVIDER") != "transformers" or not os.getenv("SYSTEM_ONE_MODEL_DIR"):
        pytest.skip("Set SYSTEM_ONE_MODEL_DIR and SYSTEM_ONE_PROVIDER=transformers for the local model")
    for answer, label in [
        ("Stack dùng LIFO", "entailment"),
        ("Stack không hoạt động theo LIFO", "contradiction"),
        ("Stack hoạt động", "neutral"),
    ]:
        body = json.dumps({"reference_answer": "Stack hoạt động theo LIFO", "student_answer": answer}).encode()
        res = client.post("/grade-short", content=body, headers=sign("POST", "/grade-short", body))
        assert res.status_code == 200
        result = res.json()
        assert result["provider"] == "system1-xlmr"
        assert result["label"] == label


def test_e5_is_opt_in_and_can_be_unavailable(monkeypatch):
    monkeypatch.delenv("E5_MODEL_DIR", raising=False)

    def post(**args):
        body = json.dumps({"texts": ["query: stack", "passage: LIFO"], **args}).encode()
        return client.post("/embed", content=body, headers=sign("POST", "/embed", body))

    assert post().json()["provider"] == "hashing"
    assert post(provider="e5").status_code == 503
    assert post(provider="e5", dim=64).status_code == 400
    monkeypatch.setenv("E5_MODEL_DIR", "test")
    monkeypatch.setattr("app._embed_e5", lambda texts: [[1.] + [0.] * 383 for _ in texts])
    result = post(provider="e5").json()
    assert result["provider"] == "e5" and len(result["embeddings"]) == 2


def test_system_one_model_source_defaults_to_hf_repo(monkeypatch):
    from app import DEFAULT_SYSTEM_ONE_REPO, _resolve_system_one_model_source, _resolve_system_one_provider

    monkeypatch.delenv("SYSTEM_ONE_MODEL_DIR", raising=False)
    monkeypatch.delenv("SYSTEM_ONE_MODEL_REPO", raising=False)
    monkeypatch.delenv("SYSTEM_ONE_PROVIDER", raising=False)
    assert _resolve_system_one_model_source() == DEFAULT_SYSTEM_ONE_REPO
    assert DEFAULT_SYSTEM_ONE_REPO == "HuuNguyen2906/sopiskill-system1"
    assert _resolve_system_one_provider() == "mock"

    monkeypatch.setenv("SYSTEM_ONE_PROVIDER", "transformers")
    assert _resolve_system_one_provider() == "transformers"
    assert _resolve_system_one_model_source() == "HuuNguyen2906/sopiskill-system1"

    monkeypatch.setenv("SYSTEM_ONE_MODEL_DIR", "/tmp/custom-system1")
    monkeypatch.delenv("SYSTEM_ONE_PROVIDER", raising=False)
    assert _resolve_system_one_provider() == "transformers"
    assert _resolve_system_one_model_source() == "/tmp/custom-system1"
