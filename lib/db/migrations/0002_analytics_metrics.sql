-- Add AI metrics columns to messages table
ALTER TABLE messages ADD COLUMN IF NOT EXISTS token_usage jsonb;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS response_time_ms integer;

-- Create query_logs table for chunk retrieval logging
CREATE TABLE IF NOT EXISTS query_logs (
  id serial PRIMARY KEY,
  conversation_id integer NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id integer REFERENCES messages(id) ON DELETE CASCADE,
  chunk_id integer NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
  rank_score real NOT NULL,
  rank_position integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Add indexes for efficient metrics queries
CREATE INDEX IF NOT EXISTS idx_query_logs_created_at ON query_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_query_logs_message_id ON query_logs(message_id);
CREATE INDEX IF NOT EXISTS idx_query_logs_chunk_id ON query_logs(chunk_id);
CREATE INDEX IF NOT EXISTS idx_messages_role_created_at ON messages(role, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_response_time ON messages(response_time_ms) WHERE response_time_ms IS NOT NULL;
