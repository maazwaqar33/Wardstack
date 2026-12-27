CREATE TABLE access_audit (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  occurred_at DATETIME(6) NOT NULL,
  operation VARCHAR(40) NOT NULL,
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  source_id BIGINT UNSIGNED NULL,
  KEY recent (workspace_id, location_id, occurred_at),
  KEY throttling (operation, occurred_at)
) ENGINE=InnoDB
