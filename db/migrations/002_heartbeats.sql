CREATE TABLE heartbeats (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  source_id BIGINT UNSIGNED NOT NULL,
  event_id BINARY(16) NOT NULL,
  observed_at DATETIME(6) NOT NULL,
  received_at DATETIME(6) NOT NULL,
  PRIMARY KEY (workspace_id, location_id, source_id, event_id),
  KEY timeline (workspace_id, location_id, received_at, source_id, event_id),
  CONSTRAINT registered_source FOREIGN KEY (workspace_id, location_id, source_id)
    REFERENCES sources (workspace_id, location_id, source_id)
) ENGINE=InnoDB
