CREATE TABLE notification_webhooks (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  incident_id BIGINT UNSIGNED NOT NULL,
  recipient TINYINT UNSIGNED NOT NULL DEFAULT 10 CHECK (recipient = 10),
  route_digest BINARY(32) NOT NULL,
  webhook_only BOOLEAN NOT NULL CHECK (webhook_only IN (0,1)),
  priority TINYINT UNSIGNED NOT NULL CHECK (priority IN (1,2)),
  delivery_state ENUM('failed','retrying','sending','pending','accepted') NOT NULL DEFAULT 'pending',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK (attempts <= 5),
  failure ENUM('unavailable','rejected','interrupted','route_changed') NULL,
  next_at DATETIME(6) NULL,
  updated_at DATETIME(6) NULL,
  lease_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id,location_id,incident_id),
  KEY due_webhook (workspace_id,location_id,webhook_only,delivery_state,next_at),
  CONSTRAINT webhook_incident FOREIGN KEY (workspace_id,location_id,incident_id)
    REFERENCES incidents(workspace_id,location_id,id) ON DELETE CASCADE
) ENGINE=InnoDB
