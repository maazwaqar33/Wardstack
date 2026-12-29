ALTER TABLE incidents
  ADD COLUMN notify_state ENUM('failed','retrying','sending','pending','accepted') NOT NULL DEFAULT 'pending',
  ADD COLUMN notify_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN notify_error ENUM('unavailable','rejected','interrupted') NULL,
  ADD COLUMN notify_next_at DATETIME(6) NULL,
  ADD COLUMN notify_updated_at DATETIME(6) NULL,
  ADD KEY delivery_queue (workspace_id,location_id,notify_state,notify_next_at,priority,id),
  ADD KEY delivery_status (workspace_id,location_id,notify_state,notify_updated_at DESC,id DESC)
