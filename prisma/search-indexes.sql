CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS transcript_chunk_search_idx ON "TranscriptChunk" USING GIN (to_tsvector('simple', coalesce(content, '')));
CREATE INDEX IF NOT EXISTS project_search_idx ON "Project" USING GIN (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(summary, '')));
CREATE INDEX IF NOT EXISTS project_title_trgm_idx ON "Project" USING GIN (title gin_trgm_ops);
