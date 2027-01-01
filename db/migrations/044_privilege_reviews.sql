CREATE TABLE privilege_reviews (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  directory_id BIGINT UNSIGNED NOT NULL,
  identity_id BIGINT UNSIGNED NOT NULL,
  version BIGINT UNSIGNED NOT NULL,
  zone VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  review_days SMALLINT NOT NULL,
  due_at DATETIME(6) NULL,
  flagged BOOLEAN NOT NULL,
  PRIMARY KEY (workspace_id,location_id,directory_id,identity_id),
  KEY privilege_due (workspace_id,location_id,due_at),
  KEY privilege_follow_up (workspace_id,location_id,flagged,directory_id,identity_id),
  CONSTRAINT valid_privilege_review CHECK (
    workspace_id>0 AND location_id>0 AND directory_id>0 AND identity_id>0 AND version>0 AND
    (review_days=-1 OR review_days BETWEEN 1 AND 365) AND flagged IN (0,1)
  )
) ENGINE=InnoDB
