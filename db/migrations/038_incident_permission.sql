ALTER TABLE management_operators
  ADD COLUMN incident_grant BIGINT UNSIGNED NULL,
  ADD CONSTRAINT registered_incident_operator CHECK (
    incident_grant IS NULL OR
    (incident_grant > 0 AND registered_at IS NOT NULL AND revoked_at IS NULL)
  )
