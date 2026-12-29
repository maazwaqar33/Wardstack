ALTER TABLE sources
  ADD COLUMN review_days SMALLINT NOT NULL DEFAULT 0 CHECK (review_days BETWEEN -1 AND 365),
  ADD COLUMN review_version BIGINT UNSIGNED NOT NULL DEFAULT 1,
  ADD COLUMN review_due_at DATETIME(6) NULL,
  ADD COLUMN review_captured_at DATETIME(6) NULL,
  ADD COLUMN review_signal_at DATETIME(6) NULL,
  ADD COLUMN review_outcome ENUM('confirm','flag') NULL,
  ADD KEY due_reviews (workspace_id,location_id,revoked_at,review_captured_at,review_due_at,source_id),
  ADD KEY flagged_reviews (workspace_id,location_id,revoked_at,review_outcome,source_id)
