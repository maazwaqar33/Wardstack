ALTER TABLE incidents
  MODIFY COLUMN state ENUM('open','investigating','resolved','dismissed','blocked') NOT NULL DEFAULT 'open'
