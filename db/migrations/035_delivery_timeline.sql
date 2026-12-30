ALTER TABLE notification_attempts
  ADD KEY delivery_finished (workspace_id,location_id,finished_at,id)
