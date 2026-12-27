CREATE TABLE enrollment_grants (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  source_id BIGINT UNSIGNED NOT NULL,
  token_digest BINARY(32) NOT NULL UNIQUE,
  cert_sha256 BINARY(32) NOT NULL,
  previous_cert BINARY(32) NULL,
  expires_at DATETIME(6) NOT NULL,
  PRIMARY KEY(workspace_id, location_id, source_id),
  KEY expiry(expires_at)
) ENGINE=InnoDB
