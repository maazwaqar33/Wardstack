ALTER TABLE signal_gaps ADD KEY gap_expiry (workspace_id,location_id,closed_at,id)
