ALTER TABLE users ADD COLUMN created_ip_hash TEXT;

CREATE INDEX idx_users_created_at ON users(created_at);
CREATE INDEX idx_users_created_ip_hash_created_at ON users(created_ip_hash, created_at);
