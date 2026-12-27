CREATE TABLE installation_owner (
  singleton TINYINT UNSIGNED NOT NULL PRIMARY KEY CHECK (singleton = 1),
  revision BIGINT UNSIGNED NOT NULL,
  protected_record BLOB NOT NULL,
  session_digest BINARY(32) NULL,
  session_expiry DATETIME(6) NULL
) ENGINE=InnoDB
