ALTER TABLE incident_steps
  MODIFY COLUMN action ENUM('investigate','resolve','dismiss','reopen','block','resume','assign','unassign') NOT NULL,
  MODIFY COLUMN reason ENUM('claimed','recovered','corrected','expected','duplicate','false_positive','review','awaiting_evidence','awaiting_approval','dependency','resumed','assigned','cleared') NOT NULL,
  ADD COLUMN actor_name VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN previous_operator VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN next_operator VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL
