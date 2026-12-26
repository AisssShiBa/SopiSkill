#!/usr/bin/env python3
"""Transform a SopiSkill Open Library pack (exported from the Polyglot core/rag
schema) into PostgreSQL COPY files matching GiaSuAI/SopiSkill's Prisma schema
(`sources`, `source_chunks`, `source_figures`) and `@sopiskill/shared` Zod
contracts.

Zero third-party dependencies (Python 3 standard library only).
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import re
import sys
import uuid
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

MAX_BYTE_SIZE = 26_214_400  # 25 MiB (matches sources_byte_size_check)
ALLOWED_SOURCE_TYPES = {"pdf", "docx", "epub", "md", "txt"}
UUID_V4_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
SHA256_RE = re.compile(r"^[0-9a-f]{64}$", re.IGNORECASE)


def deterministic_uuid4(seed: str) -> str:
    """Return a deterministic RFC 4122 UUIDv4 string derived from `seed`."""
    raw = bytearray(hashlib.sha256(seed.encode("utf-8")).digest()[:16])
    raw[6] = (raw[6] & 0x0F) | 0x40  # version 4
    raw[8] = (raw[8] & 0x3F) | 0x80  # RFC 4122 variant
    return str(uuid.UUID(bytes=bytes(raw)))


def normalize_uuid4(raw_id: str, namespace: str) -> str:
    cleaned = raw_id.strip()
    if cleaned.startswith("src_"):
        cleaned = cleaned[4:]
    if UUID_V4_RE.match(cleaned):
        return cleaned.lower()
    return deterministic_uuid4(f"{namespace}:{cleaned}")


def pg_unescape(field: str) -> Optional[str]:
    """Decode a single field from PostgreSQL text COPY format."""
    if field == r"\N":
        return None
    if "\\" not in field:
        return field
    out: List[str] = []
    i = 0
    n = len(field)
    while i < n:
        ch = field[i]
        if ch == "\\" and i + 1 < n:
            nxt = field[i + 1]
            if nxt == "n":
                out.append("\n")
            elif nxt == "r":
                out.append("\r")
            elif nxt == "t":
                out.append("\t")
            elif nxt == "b":
                out.append("\b")
            elif nxt == "f":
                out.append("\f")
            elif nxt == "v":
                out.append("\v")
            elif nxt == "\\":
                out.append("\\")
            else:
                out.append(nxt)
            i += 2
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def pg_escape(value: Optional[str]) -> str:
    """Encode a value for PostgreSQL text COPY format."""
    if value is None:
        return r"\N"
    return (
        value.replace("\\", "\\\\")
        .replace("\t", "\\t")
        .replace("\n", "\\n")
        .replace("\r", "\\r")
    )


def iter_copy_rows(gz_path: Path, columns: Sequence[str]) -> Iterable[Dict[str, Optional[str]]]:
    expected = len(columns)
    with gzip.open(gz_path, "rt", encoding="utf-8", errors="replace") as fh:
        for line_no, raw_line in enumerate(fh, start=1):
            line = raw_line.rstrip("\r\n")
            if not line or line == r"\.":
                continue
            parts = line.split("\t")
            if len(parts) != expected:
                raise ValueError(
                    f"{gz_path.name}:{line_no}: expected {expected} columns, got {len(parts)}"
                )
            yield {col: pg_unescape(val) for col, val in zip(columns, parts)}


def infer_source_type(
    raw_source_type: Optional[str],
    mime: Optional[str],
    filename: Optional[str],
) -> str:
    if raw_source_type and raw_source_type.lower() in ALLOWED_SOURCE_TYPES:
        return raw_source_type.lower()
    if filename:
        ext = Path(filename).suffix.lstrip(".").lower()
        if ext in ALLOWED_SOURCE_TYPES:
            return ext
    if mime:
        m = mime.lower()
        if "pdf" in m:
            return "pdf"
        if "epub" in m:
            return "epub"
        if "wordprocessingml" in m or "docx" in m:
            return "docx"
        if "markdown" in m:
            return "md"
        if "text/plain" in m:
            return "txt"
    return "pdf"


def parse_positive_int(raw: Optional[str]) -> Optional[int]:
    if raw is None or raw == "":
        return None
    try:
        v = int(raw)
        return v if v >= 1 else None
    except ValueError:
        return None


def parse_nonneg_int(raw: Optional[str], default: int = 0) -> int:
    if raw is None or raw == "":
        return default
    try:
        v = int(raw)
        return v if v >= 0 else default
    except ValueError:
        return default


def normalize_brief_json(raw_brief: Optional[str], title: str) -> Optional[str]:
    """Convert Polyglot `core.sources.brief` into strict `@sopiskill/shared`
    `sourceBriefSchema` (`{ summary, sections: [{ anchor, title, pageStart, pageEnd }] }`).
    """
    if not raw_brief:
        return None
    try:
        data = json.loads(raw_brief)
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None

    summary = str(data.get("summary") or data.get("what") or title).strip()
    if not summary:
        summary = title.strip() or "Public library source"

    sections_out: List[Dict[str, object]] = []
    raw_sections = data.get("sections")
    if isinstance(raw_sections, list):
        for idx, item in enumerate(raw_sections):
            if not isinstance(item, dict):
                continue
            anchor = str(item.get("anchor") or f"section-{idx + 1}").strip()[:200]
            sec_title = str(item.get("title") or anchor).strip()[:300]
            if not anchor or not sec_title:
                continue
            page_start = item.get("pageStart", item.get("pageNumber"))
            page_end = item.get("pageEnd")
            entry: Dict[str, object] = {
                "anchor": anchor,
                "title": sec_title,
            }
            if isinstance(page_start, int) and page_start >= 1:
                entry["pageStart"] = page_start
            if isinstance(page_end, int) and page_end >= 1:
                entry["pageEnd"] = page_end
            sections_out.append(entry)

    return json.dumps(
        {"summary": summary, "sections": sections_out},
        ensure_ascii=False,
        separators=(",", ":"),
    )


def hashing_embed(text: str, dim: int = 384) -> str:
    """Exact port of `ai-service/app.py:_hashing_embed(text, dim)` formatted as
    a pgvector literal `[v0,v1,...]`.
    """
    vec = [0.0] * dim
    for token in text.lower().split():
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "big") % dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign
    norm_sq = sum(v * v for v in vec)
    if norm_sq > 0.0:
        inv_norm = norm_sq ** -0.5
        return "[" + ",".join(f"{round(v * inv_norm, 6):g}" for v in vec) + "]"
    return "[" + ",".join("0" for _ in range(dim)) + "]"


def _embed_batch(args: Tuple[List[str], int]) -> List[str]:
    texts, dim = args
    return [hashing_embed(t, dim) for t in texts]


def parse_columns(manifest: dict, key: str) -> List[str]:
    cols = manifest.get("columns", {}).get(key)
    if not cols or not isinstance(cols, str):
        raise ValueError(f"manifest.json missing columns.{key}")
    return [c.strip() for c in cols.split(",") if c.strip()]


def transform_pack(
    pack_dir: Path,
    out_dir: Path,
    embed_dim: int,
    skip_embeddings: bool,
    limit: Optional[int],
    workers: int,
) -> Dict[str, int]:
    manifest_path = pack_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    cols_sources = parse_columns(manifest, "core.sources")
    cols_docs = parse_columns(manifest, "core.source_documents")
    cols_chunks = parse_columns(manifest, "rag.document_chunks")
    cols_figures = parse_columns(manifest, "rag.source_figures")

    # 1. Index source_documents by source_id for mime, byte_size, storage_key
    docs_by_source: Dict[str, Dict[str, Optional[str]]] = {}
    for row in iter_copy_rows(pack_dir / "core_source_documents.copy.gz", cols_docs):
        sid = row.get("source_id")
        if sid and sid not in docs_by_source:
            docs_by_source[sid] = row

    # 2. Transform sources -> public.sources
    out_dir.mkdir(parents=True, exist_ok=True)
    source_id_map: Dict[str, str] = {}  # raw core.sources.id -> normalized UUIDv4
    seen_target_sources: set[str] = set()
    sources_count = 0

    with (out_dir / "sources.copy").open("w", encoding="utf-8", newline="\n") as f_src:
        for row in iter_copy_rows(pack_dir / "core_sources.copy.gz", cols_sources):
            if limit is not None and sources_count >= limit:
                break
            raw_id = row.get("id")
            if not raw_id:
                continue
            target_id = normalize_uuid4(raw_id, "sopiskill:source")
            if target_id in seen_target_sources:
                continue

            doc = docs_by_source.get(raw_id, {})
            title = (row.get("title") or "Untitled Public Book").strip()[:300]
            if not title:
                title = "Untitled Public Book"

            source_type = infer_source_type(
                row.get("source_type"),
                doc.get("mime"),
                doc.get("original_filename"),
            )
            object_key = (
                (doc.get("storage_key") or f"library/{target_id}.{source_type}").strip()[:512]
            )
            raw_sha = (row.get("content_hash") or "").strip().lower()
            sha256 = raw_sha if SHA256_RE.match(raw_sha) else hashlib.sha256(
                f"sopiskill:source:{target_id}".encode("utf-8")
            ).hexdigest()

            byte_size = min(parse_nonneg_int(doc.get("byte_size"), 0), MAX_BYTE_SIZE)
            brief_json = normalize_brief_json(row.get("brief"), title)
            created_at = row.get("created_at") or "2026-01-01 00:00:00+00"

            # Columns: id, owner_id, title, source_type, object_key, sha256,
            # byte_size, status, is_public, brief_json, error_code, created_at, updated_at
            f_src.write(
                "\t".join(
                    [
                        pg_escape(target_id),
                        pg_escape(None),  # owner_id = NULL (public library)
                        pg_escape(title),
                        pg_escape(source_type),
                        pg_escape(object_key),
                        pg_escape(sha256),
                        str(byte_size),
                        "ready",
                        "t",
                        pg_escape(brief_json),
                        pg_escape(None),  # error_code
                        pg_escape(created_at),
                        pg_escape(created_at),
                    ]
                )
                + "\n"
            )
            source_id_map[raw_id] = target_id
            source_id_map[f"src_{raw_id}"] = target_id
            seen_target_sources.add(target_id)
            sources_count += 1

    # 3. Transform chunks -> public.source_chunks (streamed in batches for parallel hashing)
    chunks_count = 0
    seen_chunk_keys: set[Tuple[str, int]] = set()
    batch_meta: List[Tuple[str, str, int, str, Optional[int], str, str]] = []
    batch_size = 4000

    def flush_chunk_batch(
        fh,
        batch: List[Tuple[str, str, int, str, Optional[int], str, str]],
        executor: Optional[ProcessPoolExecutor],
    ) -> int:
        if not batch:
            return 0
        if skip_embeddings:
            embeddings: List[Optional[str]] = [None] * len(batch)
        elif executor is not None and len(batch) >= 500:
            sub_size = max(250, (len(batch) + workers - 1) // workers)
            sub_batches = [
                ([item[5] for item in batch[i : i + sub_size]], embed_dim)
                for i in range(0, len(batch), sub_size)
            ]
            embeddings = []
            for res in executor.map(_embed_batch, sub_batches):
                embeddings.extend(res)
        else:
            embeddings = [hashing_embed(item[5], embed_dim) for item in batch]

        lines: List[str] = []
        for (cid, sid, cidx, anchor, page_no, content, created_at), emb in zip(batch, embeddings):
            lines.append(
                "\t".join(
                    [
                        pg_escape(cid),
                        pg_escape(sid),
                        str(cidx),
                        pg_escape(anchor),
                        str(page_no) if page_no is not None else r"\N",
                        pg_escape(content),
                        pg_escape(emb),
                        pg_escape(created_at),
                    ]
                )
                + "\n"
            )
        fh.writelines(lines)
        return len(batch)

    executor_ctx = (
        ProcessPoolExecutor(max_workers=workers)
        if (not skip_embeddings and workers > 1)
        else None
    )
    try:
        with (out_dir / "source_chunks.copy").open("w", encoding="utf-8", newline="\n") as f_chk:
            for row in iter_copy_rows(pack_dir / "rag_document_chunks.copy.gz", cols_chunks):
                raw_sid = row.get("source_id")
                if not raw_sid or raw_sid not in source_id_map:
                    continue
                target_sid = source_id_map[raw_sid]
                chunk_index = parse_nonneg_int(row.get("chunk_index"), 0)
                key = (target_sid, chunk_index)
                if key in seen_chunk_keys:
                    continue
                seen_chunk_keys.add(key)

                raw_cid = row.get("id") or f"{target_sid}:{chunk_index}"
                target_cid = normalize_uuid4(raw_cid, "sopiskill:chunk")
                anchor = (row.get("section_anchor") or "main").strip()[:200] or "main"
                page_no = parse_positive_int(row.get("page_number"))
                content = row.get("content") or ""
                created_at = row.get("created_at") or "2026-01-01 00:00:00+00"

                batch_meta.append((target_cid, target_sid, chunk_index, anchor, page_no, content, created_at))
                if len(batch_meta) >= batch_size:
                    chunks_count += flush_chunk_batch(f_chk, batch_meta, executor_ctx)
                    batch_meta.clear()
                    if chunks_count % 50_000 < batch_size:
                        print(f"    ... transformed {chunks_count:,} chunks", file=sys.stderr, flush=True)

            if batch_meta:
                chunks_count += flush_chunk_batch(f_chk, batch_meta, executor_ctx)
                batch_meta.clear()
    finally:
        if executor_ctx is not None:
            executor_ctx.shutdown(wait=True)

    # 4. Transform figures -> public.source_figures
    figures_count = 0
    seen_fig_keys: set[Tuple[str, str]] = set()
    with (out_dir / "source_figures.copy").open("w", encoding="utf-8", newline="\n") as f_fig:
        for row in iter_copy_rows(pack_dir / "rag_source_figures.copy.gz", cols_figures):
            raw_sid = row.get("source_id")
            if not raw_sid or raw_sid not in source_id_map:
                continue
            target_sid = source_id_map[raw_sid]
            figure_key = (row.get("figure_id") or "").strip()[:128]
            if not figure_key:
                continue
            fkey = (target_sid, figure_key)
            if fkey in seen_fig_keys:
                continue
            seen_fig_keys.add(fkey)

            raw_fid = row.get("id") or f"{target_sid}:{figure_key}"
            target_fid = normalize_uuid4(raw_fid, "sopiskill:figure")
            page_no = parse_positive_int(row.get("page_number"))
            caption = (
                row.get("caption")
                or row.get("alt_text")
                or row.get("label")
                or ""
            ).strip()
            object_key = (row.get("minio_key") or f"library-figures/{target_sid}/{figure_key}.webp").strip()[:512]
            width = parse_nonneg_int(row.get("width"), 0)
            height = parse_nonneg_int(row.get("height"), 0)
            created_at = row.get("created_at") or "2026-01-01 00:00:00+00"

            # Columns: id, source_id, figure_key, page_number, caption, object_key, width, height, created_at
            f_fig.write(
                "\t".join(
                    [
                        pg_escape(target_fid),
                        pg_escape(target_sid),
                        pg_escape(figure_key),
                        str(page_no) if page_no is not None else r"\N",
                        pg_escape(caption),
                        pg_escape(object_key),
                        str(width),
                        str(height),
                        pg_escape(created_at),
                    ]
                )
                + "\n"
            )
            figures_count += 1

    return {
        "sources": sources_count,
        "chunks": chunks_count,
        "figures": figures_count,
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Transform SopiSkill library pack into Prisma schema COPY files."
    )
    parser.add_argument("--pack-dir", required=True, type=Path)
    parser.add_argument("--out-dir", required=True, type=Path)
    parser.add_argument("--embed-dim", type=int, default=384)
    parser.add_argument("--skip-embeddings", action="store_true")
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--workers", type=int, default=max(1, min(os.cpu_count() or 1, 8)))
    args = parser.parse_args()

    counts = transform_pack(
        pack_dir=args.pack_dir,
        out_dir=args.out_dir,
        embed_dim=args.embed_dim,
        skip_embeddings=args.skip_embeddings,
        limit=args.limit,
        workers=max(1, args.workers),
    )
    print(json.dumps(counts))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
