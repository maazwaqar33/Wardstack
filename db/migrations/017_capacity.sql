ALTER TABLE heartbeats
  ADD COLUMN memory_total_mib BIGINT UNSIGNED NULL,
  ADD COLUMN memory_available_mib BIGINT UNSIGNED NULL,
  ADD COLUMN spool_total_mib BIGINT UNSIGNED NULL,
  ADD COLUMN spool_available_mib BIGINT UNSIGNED NULL,
  ADD CONSTRAINT memory_reading CHECK (
    (memory_total_mib IS NULL AND memory_available_mib IS NULL) OR
    (memory_total_mib IS NOT NULL AND memory_available_mib IS NOT NULL
      AND memory_total_mib BETWEEN 1 AND 17592186044415 AND memory_available_mib <= memory_total_mib)),
  ADD CONSTRAINT spool_reading CHECK (
    (spool_total_mib IS NULL AND spool_available_mib IS NULL) OR
    (spool_total_mib IS NOT NULL AND spool_available_mib IS NOT NULL
      AND spool_total_mib BETWEEN 1 AND 17592186044415 AND spool_available_mib <= spool_total_mib))
