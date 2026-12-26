-- =========================================================
-- Migration 005: Session Backend yang Dapat Dicabut
-- =========================================================

CREATE TABLE IF NOT EXISTS user_sessions (
    session_id UUID PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id_user) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL,
    last_activity TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user
    ON user_sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_user_sessions_active
    ON user_sessions (user_id, revoked_at, expires_at);

CREATE INDEX IF NOT EXISTS idx_user_sessions_last_activity
    ON user_sessions (last_activity);
