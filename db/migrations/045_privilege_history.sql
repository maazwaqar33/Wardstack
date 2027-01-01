CREATE TABLE privilege_history (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  directory_id BIGINT UNSIGNED NOT NULL,
  identity_id BIGINT UNSIGNED NOT NULL,
  version BIGINT UNSIGNED NOT NULL,
  changed_at DATETIME(6) NOT NULL,
  action ENUM('start','cancel','confirm','flag','recheck') NOT NULL,
  reason ENUM('scheduled','cancelled','expected','unknown_owner','unexpected','missing_evidence','follow_up') NOT NULL,
  zone VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  review_days SMALLINT NOT NULL,
  previous_due_at DATETIME(6) NULL,
  due_at DATETIME(6) NULL,
  flagged BOOLEAN NOT NULL,
  PRIMARY KEY (workspace_id,location_id,directory_id,identity_id,version),
  KEY privilege_expiry (workspace_id,location_id,changed_at,directory_id,identity_id,version),
  CONSTRAINT privilege_parent FOREIGN KEY (workspace_id,location_id,directory_id,identity_id)
    REFERENCES privilege_reviews (workspace_id,location_id,directory_id,identity_id)
) ENGINE=InnoDB
