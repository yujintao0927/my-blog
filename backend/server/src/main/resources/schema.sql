CREATE TABLE IF NOT EXISTS blog_documents (
    kind VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    id VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    version BIGINT NOT NULL,
    payload LONGTEXT NOT NULL,
    PRIMARY KEY (kind, id),
    CONSTRAINT blog_document_json CHECK (JSON_VALID(payload)),
    CONSTRAINT blog_document_version CHECK (version > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS blog_idempotency (
    identity_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    response_payload LONGTEXT NULL,
    expires_at TIMESTAMP(6) NOT NULL
) ENGINE=InnoDB;
