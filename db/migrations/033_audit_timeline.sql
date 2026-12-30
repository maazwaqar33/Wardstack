ALTER TABLE access_audit
  ADD KEY audit_source_window (workspace_id,location_id,source_id,occurred_at,id)
