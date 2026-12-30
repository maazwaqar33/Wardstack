-- A NULL mask identifies a pending grant issued before scoped approval.
ALTER TABLE enrollment_grants
  ADD COLUMN collection_mask TINYINT UNSIGNED NULL,
  ADD CONSTRAINT grant_readings CHECK (collection_mask <= 7)
