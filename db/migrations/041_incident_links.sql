CREATE TABLE incident_links (
  workspace_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  primary_id BIGINT UNSIGNED NOT NULL,
  duplicate_id BIGINT UNSIGNED NOT NULL,
  linked_at DATETIME(6) NOT NULL,
  PRIMARY KEY (workspace_id,location_id,duplicate_id),
  KEY group_members (workspace_id,location_id,primary_id,duplicate_id),
  CONSTRAINT link_primary FOREIGN KEY (workspace_id,location_id,primary_id)
    REFERENCES incidents(workspace_id,location_id,id) ON DELETE CASCADE,
  CONSTRAINT link_duplicate FOREIGN KEY (workspace_id,location_id,duplicate_id)
    REFERENCES incidents(workspace_id,location_id,id) ON DELETE CASCADE
) ENGINE=InnoDB
