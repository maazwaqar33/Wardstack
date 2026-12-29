CREATE TABLE review_history (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  source_id BIGINT UNSIGNED NOT NULL,
  version BIGINT UNSIGNED NOT NULL,
  changed_at DATETIME(6) NOT NULL,
  action ENUM('schedule','pause','confirm','flag','recheck') NOT NULL,
  reason ENUM('interval','paused','expected','unknown_owner','unexpected','missing_evidence','follow_up') NOT NULL,
  review_days SMALLINT NOT NULL,
  due_at DATETIME(6) NULL,
  captured_at DATETIME(6) NULL,
  signal_at DATETIME(6) NULL,
  PRIMARY KEY (workspace_id,location_id,source_id,version),
  KEY review_expiry (workspace_id,location_id,changed_at,source_id,version),
  CONSTRAINT review_source FOREIGN KEY (workspace_id,location_id,source_id)
    REFERENCES sources (workspace_id,location_id,source_id)
) ENGINE=InnoDB
