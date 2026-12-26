#!/usr/bin/env bash
# Import a SopiSkill Open Library pack (sopiskill-library-pack.tar.gz) into
# GiaSuAI/SopiSkill's local Docker Compose stack (PostgreSQL pgvector + MinIO).
#
# Guarantees:
#   - Verifies SHA-256 checksums before importing.
#   - Maps Polyglot pack tables into Prisma `sources`, `source_chunks` (vector(384)
#     using ai-service's hashing embedder + generated `tsv`), and `source_figures`.
#   - Strictly scoped to public library records (is_public = true, owner_id IS NULL);
#     never modifies or deletes private user data.
#   - Runs all PostgreSQL writes in a single atomic transaction (all-or-nothing).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

PACK_INPUT=""
COMPOSE_FILE="${REPO_ROOT}/compose.yaml"
SKIP_FIGURES=0
SKIP_EMBEDDINGS=0
REPLACE_PUBLIC=0
DRY_RUN=0
LIMIT=""
WORKERS=""

usage() {
  cat <<'EOF'
Usage: deploy/scripts/import-library-pack.sh --pack <dir-or-tar.gz> [options]

Options:
  --pack <path>          Path to exported pack directory or .tar.gz archive (required)
  --compose-file <path>  Docker Compose file (default: compose.yaml)
  --limit <N>            Import only the first N public books (useful for quick local tests)
  --skip-embeddings      Leave source_chunks.embedding NULL (faster; full-text tsv still works)
  --skip-figures         Skip restoring MinIO library-figures images
  --replace-public       Delete unreferenced public library rows before importing
  --workers <N>          Parallel worker count for 384-dim hashing embeddings
  --dry-run              Verify and transform pack without writing to PostgreSQL or MinIO
  -h, --help             Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --pack)
      PACK_INPUT="$2"
      shift 2
      ;;
    --compose-file)
      COMPOSE_FILE="$2"
      shift 2
      ;;
    --limit)
      LIMIT="$2"
      shift 2
      ;;
    --workers)
      WORKERS="$2"
      shift 2
      ;;
    --skip-embeddings)
      SKIP_EMBEDDINGS=1
      shift
      ;;
    --skip-figures)
      SKIP_FIGURES=1
      shift
      ;;
    --replace-public)
      REPLACE_PUBLIC=1
      shift
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      if [[ -z "${PACK_INPUT}" ]]; then
        PACK_INPUT="$1"
        shift
      else
        echo "[ERROR] Unknown option: $1" >&2
        usage >&2
        exit 1
      fi
      ;;
  esac
done

if [[ -z "${PACK_INPUT}" ]]; then
  echo "[ERROR] --pack <dir-or-tar.gz> is required." >&2
  usage >&2
  exit 1
fi

if [[ ! -e "${PACK_INPUT}" ]]; then
  echo "[ERROR] Pack path does not exist: ${PACK_INPUT}" >&2
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "[ERROR] python3 is required to transform the library pack." >&2
  exit 1
fi

# Load optional .env defaults from repo root
if [[ -f "${REPO_ROOT}/.env" ]]; then
  while IFS='=' read -r k v; do
    [[ -z "${k}" || "${k}" =~ ^[[:space:]]*# ]] && continue
    k="${k// /}"
    v="${v%$'\r'}"
    v="${v#\"}"
    v="${v%\"}"
    v="${v#\'}"
    v="${v%\'}"
    if [[ -z "${!k+x}" ]]; then
      export "${k}=${v}"
    fi
  done < <(grep -E '^[A-Za-z_][A-Za-z0-9_]*=' "${REPO_ROOT}/.env" || true)
fi

PG_USER="${POSTGRES_USER:-sopiskill}"
PG_DB="${POSTGRES_DB:-sopiskill_dev}"
MINIO_USER="${MINIO_ROOT_USER:-sopiskill}"
MINIO_PASS="${MINIO_ROOT_PASSWORD:-sopiskill_minio_dev}"
MINIO_BUCKET="${MINIO_BUCKET:-sopiskill}"

TMP_WORK="$(mktemp -d)"
cleanup() {
  if [[ -n "${TMP_WORK}" && -d "${TMP_WORK}" ]]; then
    rm -rf "${TMP_WORK}"
  fi
}
trap cleanup EXIT

PACK_DIR="${PACK_INPUT}"
if [[ -f "${PACK_INPUT}" ]]; then
  echo "[1/6] Extracting archive '${PACK_INPUT}'..."
  mkdir -p "${TMP_WORK}/extract"
  tar -xzf "${PACK_INPUT}" -C "${TMP_WORK}/extract"
  if [[ -f "${TMP_WORK}/extract/manifest.json" ]]; then
    PACK_DIR="${TMP_WORK}/extract"
  else
    SUBDIR="$(find "${TMP_WORK}/extract" -mindepth 1 -maxdepth 2 -name manifest.json -printf '%h\n' | head -n 1)"
    if [[ -z "${SUBDIR}" ]]; then
      echo "[ERROR] Could not locate manifest.json inside archive '${PACK_INPUT}'." >&2
      exit 1
    fi
    PACK_DIR="${SUBDIR}"
  fi
else
  echo "[1/6] Using extracted pack directory '${PACK_INPUT}'..."
  PACK_DIR="$(cd "${PACK_INPUT}" && pwd)"
fi

if [[ ! -f "${PACK_DIR}/manifest.json" ]]; then
  echo "[ERROR] manifest.json not found in '${PACK_DIR}'." >&2
  exit 1
fi

echo "[2/6] Verifying SHA-256 checksums..."
if [[ -f "${PACK_DIR}/SHA256SUMS" ]]; then
  (cd "${PACK_DIR}" && sha256sum -c SHA256SUMS >/dev/null)
  echo "  Checksums OK."
else
  echo "  [WARN] SHA256SUMS not found; skipping checksum verification."
fi

echo "[3/6] Transforming pack into GiaSuAI/SopiSkill Prisma COPY format..."
OUT_DIR="${TMP_WORK}/copy"
TRANSFORM_ARGS=(
  --pack-dir "${PACK_DIR}"
  --out-dir "${OUT_DIR}"
  --embed-dim 384
)
if [[ "${SKIP_EMBEDDINGS}" -eq 1 ]]; then
  TRANSFORM_ARGS+=(--skip-embeddings)
fi
if [[ -n "${LIMIT}" ]]; then
  TRANSFORM_ARGS+=(--limit "${LIMIT}")
fi
if [[ -n "${WORKERS}" ]]; then
  TRANSFORM_ARGS+=(--workers "${WORKERS}")
fi

TRANSFORM_SUMMARY="$(python3 "${SCRIPT_DIR}/transform_library_pack.py" "${TRANSFORM_ARGS[@]}")"
echo "  Transformed: ${TRANSFORM_SUMMARY}"

if [[ "${DRY_RUN}" -eq 1 ]]; then
  echo ""
  echo "Dry-run complete! No changes were written to PostgreSQL or MinIO."
  exit 0
fi

dc() {
  docker compose -f "${COMPOSE_FILE}" "$@"
}

pg_exec() {
  dc exec -T postgres psql -v ON_ERROR_STOP=1 -U "${PG_USER}" -d "${PG_DB}" "$@"
}

if [[ -z "$(dc ps -q postgres)" ]]; then
  echo "[ERROR] postgres container is not running. Start it with: docker compose up -d postgres minio" >&2
  exit 1
fi

echo "[4/6] Restoring PostgreSQL public library tables in a single transaction..."
{
  cat <<'SQL'
BEGIN;
SET LOCAL synchronous_commit = OFF;

CREATE TEMP TABLE tmp_sources (
  id UUID NOT NULL,
  owner_id UUID NULL,
  title VARCHAR(300) NOT NULL,
  source_type VARCHAR(16) NOT NULL,
  object_key VARCHAR(512) NOT NULL,
  sha256 VARCHAR(64) NOT NULL,
  byte_size INT NOT NULL,
  status VARCHAR(16) NOT NULL,
  is_public BOOLEAN NOT NULL,
  brief_json JSONB NULL,
  error_code VARCHAR(100) NULL,
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL
) ON COMMIT DROP;

CREATE TEMP TABLE tmp_source_chunks (
  id UUID NOT NULL,
  source_id UUID NOT NULL,
  chunk_index INT NOT NULL,
  section_anchor VARCHAR(200) NOT NULL,
  page_number INT NULL,
  content TEXT NOT NULL,
  embedding vector(384) NULL,
  created_at TIMESTAMPTZ(3) NOT NULL
) ON COMMIT DROP;

CREATE TEMP TABLE tmp_source_figures (
  id UUID NOT NULL,
  source_id UUID NOT NULL,
  figure_key VARCHAR(128) NOT NULL,
  page_number INT NULL,
  caption TEXT NOT NULL,
  object_key VARCHAR(512) NOT NULL,
  width INT NOT NULL,
  height INT NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL
) ON COMMIT DROP;

COPY tmp_sources (id, owner_id, title, source_type, object_key, sha256, byte_size, status, is_public, brief_json, error_code, created_at, updated_at) FROM STDIN;
SQL
  cat "${OUT_DIR}/sources.copy"
  cat <<'SQL'
\.

COPY tmp_source_chunks (id, source_id, chunk_index, section_anchor, page_number, content, embedding, created_at) FROM STDIN;
SQL
  cat "${OUT_DIR}/source_chunks.copy"
  cat <<'SQL'
\.

COPY tmp_source_figures (id, source_id, figure_key, page_number, caption, object_key, width, height, created_at) FROM STDIN;
SQL
  cat "${OUT_DIR}/source_figures.copy"
  cat <<'SQL'
\.

SQL

  if [[ "${REPLACE_PUBLIC}" -eq 1 ]]; then
    cat <<'SQL'
DELETE FROM source_figures f
USING sources s
WHERE f.source_id = s.id
  AND s.is_public = true
  AND s.owner_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM course_sources cs WHERE cs.source_id = s.id)
  AND NOT EXISTS (SELECT 1 FROM lesson_citations lc WHERE lc.source_id = s.id);

DELETE FROM source_chunks c
USING sources s
WHERE c.source_id = s.id
  AND s.is_public = true
  AND s.owner_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM course_sources cs WHERE cs.source_id = s.id)
  AND NOT EXISTS (SELECT 1 FROM lesson_citations lc WHERE lc.source_id = s.id);

DELETE FROM sources s
WHERE s.is_public = true
  AND s.owner_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM course_sources cs WHERE cs.source_id = s.id)
  AND NOT EXISTS (SELECT 1 FROM lesson_citations lc WHERE lc.source_id = s.id);

SQL
  fi

  cat <<'SQL'
-- Drop heavy secondary indexes during bulk load so 1M-row insert avoids random HNSW I/O thrashing
DROP INDEX IF EXISTS source_chunks_embedding_hnsw_idx;
DROP INDEX IF EXISTS source_chunks_tsv_gin_idx;

INSERT INTO sources (id, owner_id, title, source_type, object_key, sha256, byte_size, status, is_public, brief_json, error_code, created_at, updated_at)
SELECT id, owner_id, title, source_type, object_key, sha256, byte_size, status, is_public, brief_json, error_code, created_at, updated_at
FROM tmp_sources
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  source_type = EXCLUDED.source_type,
  object_key = EXCLUDED.object_key,
  byte_size = EXCLUDED.byte_size,
  status = EXCLUDED.status,
  is_public = true,
  brief_json = EXCLUDED.brief_json,
  updated_at = EXCLUDED.updated_at
WHERE sources.owner_id IS NULL AND sources.is_public = true;

INSERT INTO source_chunks (id, source_id, chunk_index, section_anchor, page_number, content, embedding, created_at)
SELECT c.id, c.source_id, c.chunk_index, c.section_anchor, c.page_number, c.content, c.embedding, c.created_at
FROM tmp_source_chunks c
WHERE c.source_id IN (SELECT id FROM sources WHERE is_public = true AND owner_id IS NULL)
ON CONFLICT (source_id, chunk_index) DO UPDATE SET
  section_anchor = EXCLUDED.section_anchor,
  page_number = EXCLUDED.page_number,
  content = EXCLUDED.content,
  embedding = COALESCE(EXCLUDED.embedding, source_chunks.embedding);

INSERT INTO source_figures (id, source_id, figure_key, page_number, caption, object_key, width, height, created_at)
SELECT f.id, f.source_id, f.figure_key, f.page_number, f.caption, f.object_key, f.width, f.height, f.created_at
FROM tmp_source_figures f
WHERE f.source_id IN (SELECT id FROM sources WHERE is_public = true AND owner_id IS NULL)
ON CONFLICT (source_id, figure_key) DO UPDATE SET
  page_number = EXCLUDED.page_number,
  caption = EXCLUDED.caption,
  object_key = EXCLUDED.object_key,
  width = EXCLUDED.width,
  height = EXCLUDED.height;

SET LOCAL maintenance_work_mem = '1GB';
-- Keep parallel maintenance workers at 0 so Docker's default 64MB /dev/shm is never exceeded
SET LOCAL max_parallel_maintenance_workers = 0;
CREATE INDEX source_chunks_tsv_gin_idx ON source_chunks USING gin (tsv);
CREATE INDEX source_chunks_embedding_hnsw_idx ON source_chunks USING hnsw (embedding vector_cosine_ops);

COMMIT;
ANALYZE sources;
ANALYZE source_chunks;
ANALYZE source_figures;
SQL
} | pg_exec -q

HAS_FIGURES_ARCHIVE="$(python3 -c 'import json,sys; print(str(json.load(open(sys.argv[1])).get("hasFiguresArchive", False)).lower())' "${PACK_DIR}/manifest.json")"
if [[ "${SKIP_FIGURES}" -eq 0 && "${HAS_FIGURES_ARCHIVE}" == "true" && -f "${PACK_DIR}/library-figures.tar.gz" ]]; then
  echo "[5/6] Restoring MinIO figure assets into bucket '${MINIO_BUCKET}'..."
  MINIO_CID="$(dc ps -q minio || true)"
  if [[ -z "${MINIO_CID}" ]]; then
    echo "  [WARN] minio container is not running; skipping figure upload (re-run with minio up, or pass --skip-figures)." >&2
  elif dc exec -T minio sh -c "command -v mc >/dev/null 2>&1"; then
    dc exec -T minio sh -c "rm -rf /tmp/sopiskill-import-figs && mkdir -p /tmp/sopiskill-import-figs"
    gzip -dc "${PACK_DIR}/library-figures.tar.gz" | docker cp - "${MINIO_CID}:/tmp/sopiskill-import-figs/"
    dc exec -T minio sh -c "
      set -eu
      mc --config-dir /tmp/.mc-import alias set local http://127.0.0.1:9000 '${MINIO_USER}' '${MINIO_PASS}' >/dev/null
      mc --config-dir /tmp/.mc-import mb --ignore-existing 'local/${MINIO_BUCKET}' >/dev/null
      if [ -d /tmp/sopiskill-import-figs/library-figures ]; then
        mc --config-dir /tmp/.mc-import mirror --overwrite --quiet /tmp/sopiskill-import-figs/library-figures 'local/${MINIO_BUCKET}/library-figures'
      fi
      rm -rf /tmp/sopiskill-import-figs /tmp/.mc-import
    "
  else
    echo "  Extracting library-figures.tar.gz and mirroring via minio/mc container..."
    mkdir -p "${TMP_WORK}/figs"
    tar -xzf "${PACK_DIR}/library-figures.tar.gz" -C "${TMP_WORK}/figs"
    if [[ -d "${TMP_WORK}/figs/library-figures" ]]; then
      docker run --rm \
        --network "container:${MINIO_CID}" \
        -v "${TMP_WORK}/figs/library-figures:/import:ro" \
        --entrypoint sh \
        minio/mc:latest -c "
          set -eu
          mc --config-dir /tmp/.mc alias set local http://127.0.0.1:9000 '${MINIO_USER}' '${MINIO_PASS}' >/dev/null
          mc --config-dir /tmp/.mc mb --ignore-existing 'local/${MINIO_BUCKET}' >/dev/null
          mc --config-dir /tmp/.mc mirror --overwrite --quiet /import 'local/${MINIO_BUCKET}/library-figures'
        "
    fi
  fi
else
  echo "[5/6] Skipping MinIO figure assets."
fi

echo "[6/6] Verifying imported counts..."
AFTER_COUNTS="$(pg_exec -tAF '|' -c "
  SELECT
    (SELECT count(*) FROM sources WHERE is_public = true AND owner_id IS NULL),
    (SELECT count(*) FROM source_chunks c JOIN sources s ON s.id = c.source_id WHERE s.is_public = true AND s.owner_id IS NULL),
    (SELECT count(*) FROM source_figures f JOIN sources s ON s.id = f.source_id WHERE s.is_public = true AND s.owner_id IS NULL)
")"
IFS='|' read -r A_SOURCES A_CHUNKS A_FIGURES <<< "${AFTER_COUNTS}"

echo ""
echo "Import complete!"
echo "  Public books in DB : ${A_SOURCES}"
echo "  Public chunks      : ${A_CHUNKS}"
echo "  Public figures     : ${A_FIGURES}"
