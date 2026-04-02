-- GIN index for full-text search on document_chunks.search_vector
-- This enables fast tsvector @@ tsquery matching used in RAG retrieval
CREATE INDEX CONCURRENTLY IF NOT EXISTS document_chunks_search_vector_gin_idx
  ON document_chunks USING GIN (search_vector)
  WHERE search_vector IS NOT NULL;
