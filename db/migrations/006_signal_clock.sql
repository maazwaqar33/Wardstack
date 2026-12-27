CREATE TABLE signal_clock (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  revision BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (workspace_id,location_id)
) ENGINE=InnoDB
