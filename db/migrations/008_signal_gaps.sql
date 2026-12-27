CREATE TABLE signal_gaps (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  source_id BIGINT UNSIGNED NOT NULL,
  cert_sha256 BINARY(32) NOT NULL,
  last_seen DATETIME(6) NOT NULL,
  opened_at DATETIME(6) NOT NULL,
  closed_at DATETIME(6) NULL,
  resolution ENUM('reporting','rotated','revoked') NULL,
  rule_version SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  active TINYINT GENERATED ALWAYS AS (IF(closed_at IS NULL,1,NULL)) STORED,
  UNIQUE KEY one_open (workspace_id,location_id,source_id,active),
  KEY open_queue (active,id),
  KEY scoped_history (workspace_id,location_id,id),
  CONSTRAINT gap_source FOREIGN KEY (workspace_id,location_id,source_id)
    REFERENCES sources(workspace_id,location_id,source_id)
) ENGINE=InnoDB
