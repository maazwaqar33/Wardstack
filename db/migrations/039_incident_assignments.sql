ALTER TABLE incidents
  ADD COLUMN assigned_operator VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN assigned_grant BIGINT UNSIGNED NULL,
  ADD CONSTRAINT complete_assignment CHECK (
    (assigned_operator IS NULL) = (assigned_grant IS NULL)
  ),
  ADD KEY assigned_cases (workspace_id,location_id,assigned_operator,assigned_grant,id DESC)
