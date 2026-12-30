ALTER TABLE signal_gaps
  ADD KEY gap_opened (workspace_id,location_id,opened_at,id),
  ADD KEY gap_source_opened (workspace_id,location_id,source_id,opened_at,id),
  ADD KEY gap_source_closed (workspace_id,location_id,source_id,closed_at,id)
