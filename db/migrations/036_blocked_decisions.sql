ALTER TABLE incident_steps
  MODIFY COLUMN action ENUM('investigate','resolve','dismiss','reopen','block','resume') NOT NULL,
  MODIFY COLUMN reason ENUM('claimed','recovered','corrected','expected','duplicate','false_positive','review','awaiting_evidence','awaiting_approval','dependency','resumed') NOT NULL
