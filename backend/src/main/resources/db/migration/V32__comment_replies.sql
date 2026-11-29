ALTER TABLE comments
    ADD COLUMN parent_comment_id UUID REFERENCES comments(id) ON DELETE CASCADE,
    ADD CONSTRAINT comments_not_own_parent CHECK (parent_comment_id <> id);

CREATE INDEX idx_comments_parent_created ON comments(parent_comment_id, created_at);
