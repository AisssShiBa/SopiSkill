CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE "sources" (
  "id" UUID NOT NULL,
  "owner_id" UUID NULL,
  "title" VARCHAR(300) NOT NULL,
  "source_type" VARCHAR(16) NOT NULL,
  "object_key" VARCHAR(512) NOT NULL,
  "sha256" VARCHAR(64) NOT NULL,
  "byte_size" INT NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'uploaded',
  "is_public" BOOLEAN NOT NULL DEFAULT false,
  "brief_json" JSONB NULL,
  "error_code" VARCHAR(100) NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "sources_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sources_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "sources_source_type_check" CHECK ("source_type" IN ('pdf','docx','epub','md','txt')),
  CONSTRAINT "sources_status_check" CHECK ("status" IN ('uploaded','ingesting','ready','failed')),
  CONSTRAINT "sources_byte_size_check" CHECK ("byte_size" >= 0 AND "byte_size" <= 26214400)
);
CREATE UNIQUE INDEX "sources_owner_id_sha256_key" ON "sources"("owner_id","sha256");
CREATE INDEX "sources_owner_id_created_at_idx" ON "sources"("owner_id","created_at" DESC);
CREATE INDEX "sources_is_public_status_idx" ON "sources"("is_public","status");

CREATE TABLE "source_chunks" (
  "id" UUID NOT NULL,
  "source_id" UUID NOT NULL,
  "chunk_index" INT NOT NULL,
  "section_anchor" VARCHAR(200) NOT NULL,
  "page_number" INT NULL,
  "content" TEXT NOT NULL,
  "embedding" vector(384),
  "tsv" tsvector GENERATED ALWAYS AS (to_tsvector('simple', "content")) STORED,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "source_chunks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "source_chunks_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "source_chunks_source_id_chunk_index_key" ON "source_chunks"("source_id","chunk_index");
CREATE INDEX "source_chunks_embedding_hnsw_idx" ON "source_chunks" USING hnsw ("embedding" vector_cosine_ops);
CREATE INDEX "source_chunks_tsv_gin_idx" ON "source_chunks" USING gin ("tsv");

CREATE TABLE "source_figures" (
  "id" UUID NOT NULL,
  "source_id" UUID NOT NULL,
  "figure_key" VARCHAR(128) NOT NULL,
  "page_number" INT NULL,
  "caption" TEXT NOT NULL,
  "object_key" VARCHAR(512) NOT NULL,
  "width" INT NOT NULL,
  "height" INT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "source_figures_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "source_figures_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "source_figures_source_id_figure_key_key" ON "source_figures"("source_id","figure_key");

CREATE TABLE "course_sources" (
  "course_id" UUID NOT NULL,
  "source_id" UUID NOT NULL,
  "role" VARCHAR(16) NOT NULL DEFAULT 'primary',
  "selected_section_anchors" JSONB NOT NULL DEFAULT '[]',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "course_sources_pkey" PRIMARY KEY ("course_id","source_id"),
  CONSTRAINT "course_sources_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "course_sources_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "course_sources_role_check" CHECK ("role" IN ('primary','reference'))
);

CREATE TABLE "lesson_citations" (
  "id" UUID NOT NULL,
  "lesson_id" UUID NOT NULL,
  "source_id" UUID NOT NULL,
  "chunk_id" UUID NOT NULL,
  "page_number" INT NULL,
  "quote" TEXT NOT NULL,
  "verified" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lesson_citations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lesson_citations_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "lesson_citations_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "lesson_citations_chunk_id_fkey" FOREIGN KEY ("chunk_id") REFERENCES "source_chunks"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "lesson_citations_lesson_id_idx" ON "lesson_citations"("lesson_id");
CREATE INDEX "lesson_citations_chunk_id_idx" ON "lesson_citations"("chunk_id");
