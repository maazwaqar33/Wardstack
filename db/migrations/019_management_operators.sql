CREATE TABLE management_operators (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  operator_name VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  inventory_role ENUM('viewer','reviewer') NOT NULL,
  revision BIGINT UNSIGNED NOT NULL,
  invite_digest BINARY(32) NULL,
  invite_expiry DATETIME(6) NULL,
  device_label VARCHAR(64) CHARACTER SET ascii NULL,
  registered_at DATETIME(6) NULL,
  protected_record BLOB NULL,
  session_digest BINARY(32) NULL,
  session_expiry DATETIME(6) NULL,
  revoked_at DATETIME(6) NULL,
  PRIMARY KEY (workspace_id,location_id,operator_name),
  UNIQUE KEY operator_session (session_digest),
  KEY operator_directory (workspace_id,location_id,revoked_at,operator_name),
  CONSTRAINT operator_state CHECK (
    (revoked_at IS NOT NULL AND invite_digest IS NULL AND protected_record IS NULL AND session_digest IS NULL)
    OR (revoked_at IS NULL AND invite_digest IS NOT NULL AND invite_expiry IS NOT NULL
        AND protected_record IS NULL AND session_digest IS NULL)
    OR (revoked_at IS NULL AND invite_digest IS NULL AND protected_record IS NOT NULL
        AND registered_at IS NOT NULL AND device_label IS NOT NULL)
  )
) ENGINE=InnoDB
