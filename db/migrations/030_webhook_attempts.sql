-- Migration 028's first inline check limits recipient numbers to 1 through 9.
ALTER TABLE notification_attempts
  DROP CHECK notification_attempts_chk_1,
  MODIFY COLUMN route_kind ENUM('primary','additional','fallback','escalation','webhook') NOT NULL,
  ADD CONSTRAINT attempt_recipient CHECK (
    (recipient BETWEEN 1 AND 9 AND route_kind <> 'webhook') OR
    (recipient = 10 AND route_kind = 'webhook')
  )
