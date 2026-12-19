-- Track per-RSVP 3-hour event reminder delivery so each attendee is notified once per event start time.
-- Shared across SQLite (PRAGMA-guarded by migrator) and PostgreSQL.

ALTER TABLE event_rsvps ADD COLUMN IF NOT EXISTS reminder_3h_sent_at TEXT;
ALTER TABLE event_rsvps ADD COLUMN IF NOT EXISTS reminder_3h_for_start TEXT;
