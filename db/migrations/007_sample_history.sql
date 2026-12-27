ALTER TABLE heartbeats
  ADD COLUMN revision BIGINT UNSIGNED NULL,
  ADD COLUMN linux_arch VARCHAR(16) CHARACTER SET ascii NULL,
  ADD COLUMN logical_cpus SMALLINT UNSIGNED NULL,
  ADD COLUMN pending INT UNSIGNED NULL,
  ADD COLUMN quarantined BIGINT UNSIGNED NULL,
  ADD COLUMN refused BIGINT UNSIGNED NULL,
  ADD UNIQUE KEY scope_revision (workspace_id,location_id,revision),
  ADD KEY event_window (workspace_id,location_id,received_at,revision),
  ADD KEY source_window (workspace_id,location_id,source_id,received_at,revision)
