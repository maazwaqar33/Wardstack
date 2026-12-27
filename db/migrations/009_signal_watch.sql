ALTER TABLE sources ADD KEY stale_sources (revoked_at,last_seen,workspace_id,location_id,source_id)
