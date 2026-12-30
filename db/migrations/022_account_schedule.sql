ALTER TABLE sources
  ADD COLUMN account_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN account_days TINYINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN account_due_at DATETIME(6) NULL,
  ADD COLUMN account_feed BINARY(32) NULL,
  ADD KEY account_due (workspace_id,location_id,revoked_at,account_due_at,source_id),
  ADD CONSTRAINT account_schedule_state CHECK (
    (account_days=0 AND account_due_at IS NULL AND account_feed IS NULL) OR
    (account_days IN (1,7,30) AND account_due_at IS NOT NULL AND account_feed IS NOT NULL))
