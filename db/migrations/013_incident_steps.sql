CREATE TABLE incident_steps (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  incident_id BIGINT UNSIGNED NOT NULL,
  version BIGINT UNSIGNED NOT NULL,
  changed_at DATETIME(6) NOT NULL,
  action ENUM('investigate','resolve','dismiss','reopen') NOT NULL,
  reason ENUM('claimed','recovered','corrected','expected','duplicate','false_positive','review') NOT NULL,
  hits BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (workspace_id,location_id,incident_id,version),
  CONSTRAINT incident_history FOREIGN KEY (workspace_id,location_id,incident_id)
    REFERENCES incidents(workspace_id,location_id,id) ON DELETE CASCADE
) ENGINE=InnoDB
