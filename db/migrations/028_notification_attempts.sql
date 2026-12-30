CREATE TABLE notification_attempts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  incident_id BIGINT UNSIGNED NOT NULL,
  recipient TINYINT UNSIGNED NOT NULL CHECK (recipient BETWEEN 1 AND 9),
  lease_version BIGINT UNSIGNED NOT NULL,
  attempt TINYINT UNSIGNED NOT NULL CHECK (attempt BETWEEN 1 AND 5),
  route_kind ENUM('primary','additional','fallback','escalation') NOT NULL,
  started_at DATETIME(6) NOT NULL,
  finished_at DATETIME(6) NULL,
  outcome ENUM('sending','accepted','retrying','failed','interrupted') NOT NULL DEFAULT 'sending',
  failure ENUM('unavailable','rejected','interrupted') NULL,
  UNIQUE KEY one_attempt (workspace_id,location_id,incident_id,recipient,lease_version),
  KEY attempt_history (workspace_id,location_id,incident_id,id DESC),
  CONSTRAINT attempted_incident FOREIGN KEY (workspace_id,location_id,incident_id)
    REFERENCES incidents(workspace_id,location_id,id) ON DELETE CASCADE
) ENGINE=InnoDB
