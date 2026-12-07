CREATE TABLE IF NOT EXISTS blog_idempotency (
    identity_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    response_payload LONGTEXT NULL,
    expires_at TIMESTAMP(6) NOT NULL,
    INDEX blog_idempotency_expiry (expires_at)
) ENGINE=InnoDB;
