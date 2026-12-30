CREATE TABLE notification_escalations (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  incident_id BIGINT UNSIGNED NOT NULL,
  recipient TINYINT UNSIGNED NOT NULL DEFAULT 9 CHECK (recipient = 9),
  route_digest BINARY(32) NOT NULL,
  due_at DATETIME(6) NOT NULL,
  stopped_at DATETIME(6) NULL,
  delivery_state ENUM('failed','retrying','sending','pending','accepted') NOT NULL DEFAULT 'pending',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK (attempts <= 5),
  failure ENUM('unavailable','rejected','interrupted','route_changed') NULL,
  next_at DATETIME(6) NULL,
  updated_at DATETIME(6) NULL,
  lease_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id,location_id,incident_id),
  KEY due_escalation (workspace_id,location_id,stopped_at,delivery_state,next_at),
  CONSTRAINT escalation_incident FOREIGN KEY (workspace_id,location_id,incident_id)
    REFERENCES incidents(workspace_id,location_id,id) ON DELETE CASCADE
) ENGINE=InnoDB
