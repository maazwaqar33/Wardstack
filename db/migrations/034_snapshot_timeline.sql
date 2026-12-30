ALTER TABLE account_snapshots
  ADD KEY snapshot_source_window (workspace_id,location_id,source_id,captured_at,id)
