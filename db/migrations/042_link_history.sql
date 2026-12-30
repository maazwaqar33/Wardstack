ALTER TABLE incident_steps
  MODIFY COLUMN action ENUM('investigate','resolve','dismiss','reopen','block','resume','assign','unassign','add_duplicate','mark_duplicate','remove_duplicate','unmark_duplicate') NOT NULL,
  MODIFY COLUMN reason ENUM('claimed','recovered','corrected','expected','duplicate','false_positive','review','awaiting_evidence','awaiting_approval','dependency','resumed','assigned','cleared','distinct') NOT NULL,
  ADD COLUMN related_id BIGINT UNSIGNED NULL,
  ADD COLUMN related_version BIGINT UNSIGNED NULL
