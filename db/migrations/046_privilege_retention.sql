ALTER TABLE retention_state
  ADD COLUMN privilege_history_days SMALLINT UNSIGNED NOT NULL DEFAULT 180,
  ADD CONSTRAINT valid_privilege_period CHECK (privilege_history_days BETWEEN 1 AND 3650)
