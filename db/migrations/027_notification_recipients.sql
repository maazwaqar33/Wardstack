CREATE TABLE notification_recipients (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  incident_id BIGINT UNSIGNED NOT NULL,
  recipient TINYINT UNSIGNED NOT NULL CHECK (recipient BETWEEN 1 AND 8),
  route_digest BINARY(32) NULL,
  delivery_state ENUM('failed','retrying','sending','pending','accepted') NOT NULL DEFAULT 'pending',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK (attempts <= 5),
  failure ENUM('unavailable','rejected','interrupted','route_changed') NULL,
  next_at DATETIME(6) NULL,
  updated_at DATETIME(6) NULL,
  lease_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id,location_id,incident_id,recipient),
  UNIQUE KEY distinct_route (workspace_id,location_id,incident_id,route_digest),
  KEY failed_routes (workspace_id,location_id,delivery_state,updated_at DESC,incident_id DESC),
  CHECK (recipient = 1 OR route_digest IS NOT NULL),
  CONSTRAINT delivery_incident FOREIGN KEY (workspace_id,location_id,incident_id)
    REFERENCES incidents(workspace_id,location_id,id) ON DELETE CASCADE
) ENGINE=InnoDB
