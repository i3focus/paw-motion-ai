-- ADR-0027: password reset tokens (hash at rest, single-use, 30min TTL) + tokenVersion for session revocation.

CREATE TABLE password_reset_tokens (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_type varchar(16) NOT NULL CHECK (subject_type IN ('owner', 'partner')),
    subject_id   uuid NOT NULL,
    token_hash   varchar(64) NOT NULL,
    expires_at   timestamptz NOT NULL,
    used_at      timestamptz,
    invalidated  boolean NOT NULL DEFAULT false,
    created_at   timestamptz NOT NULL DEFAULT now()
);
-- Um hash ativo por vez por subject; lookup por hash e por subject.
CREATE UNIQUE INDEX idx_prt_token_hash ON password_reset_tokens (token_hash);
CREATE INDEX idx_prt_subject ON password_reset_tokens (subject_type, subject_id);

ALTER TABLE owners ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 0;
