CREATE TABLE sources (
  cert_sha256 BINARY(32) NOT NULL PRIMARY KEY,
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  source_id BIGINT UNSIGNED NOT NULL,
  revoked_at DATETIME(6) NULL,
  last_seen DATETIME(6) NULL,
  UNIQUE KEY source_scope (workspace_id, location_id, source_id),
  KEY coverage (workspace_id, location_id, revoked_at, last_seen)
) ENGINE=InnoDB
