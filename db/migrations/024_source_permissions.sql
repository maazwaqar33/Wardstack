-- Existing sources were approved for every v1 reading. The next migration
-- changes the default for new sources without rewriting previous approvals.
ALTER TABLE sources
  ADD COLUMN collection_mask TINYINT UNSIGNED NOT NULL DEFAULT 7,
  ADD CONSTRAINT supported_readings CHECK (collection_mask <= 7)
