ALTER TABLE retention_state
  ADD COLUMN policy_version BIGINT UNSIGNED NOT NULL DEFAULT 1,
  ADD COLUMN heartbeats_days SMALLINT UNSIGNED NOT NULL DEFAULT 14,
  ADD COLUMN signal_gaps_days SMALLINT UNSIGNED NOT NULL DEFAULT 90,
  ADD COLUMN incidents_days SMALLINT UNSIGNED NOT NULL DEFAULT 90,
  ADD COLUMN review_history_days SMALLINT UNSIGNED NOT NULL DEFAULT 180,
  ADD COLUMN account_snapshots_days SMALLINT UNSIGNED NOT NULL DEFAULT 90,
  ADD COLUMN inventory_decisions_days SMALLINT UNSIGNED NOT NULL DEFAULT 180,
  ADD COLUMN access_audit_days SMALLINT UNSIGNED NOT NULL DEFAULT 180,
  ADD CONSTRAINT valid_retention_policy CHECK (
    policy_version > 0 AND held IN (0,1) AND
    heartbeats_days BETWEEN 8 AND 3650 AND signal_gaps_days BETWEEN 1 AND 3650 AND
    incidents_days BETWEEN 1 AND 3650 AND review_history_days BETWEEN 1 AND 3650 AND
    account_snapshots_days BETWEEN 1 AND 3650 AND inventory_decisions_days BETWEEN 1 AND 3650 AND
    access_audit_days BETWEEN 1 AND 3650
  )
