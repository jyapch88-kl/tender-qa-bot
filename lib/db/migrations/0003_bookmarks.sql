-- Create bookmarks table for saving assistant messages
CREATE TABLE IF NOT EXISTS bookmarks (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES user_access(id) ON DELETE CASCADE,
  message_id integer NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  conversation_id integer NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, message_id)
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_user_id ON bookmarks(user_id);
CREATE INDEX IF NOT EXISTS idx_bookmarks_message_id ON bookmarks(message_id);
