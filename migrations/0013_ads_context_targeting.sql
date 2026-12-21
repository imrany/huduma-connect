-- Extend sponsor_ad_campaigns with Kenyan public holiday, date mode, audience, event, room type, and pacing fields.
-- Shared SQLite and PostgreSQL migration.

-- @sqlite
ALTER TABLE sponsor_ad_campaigns ADD COLUMN date_mode TEXT NOT NULL DEFAULT 'any';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN target_holiday_keys TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN target_moments TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN include_holiday_eve INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sponsor_ad_campaigns ADD COLUMN specific_dates TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN target_audiences TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN target_counties TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN target_room_types TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN target_event_mode TEXT NOT NULL DEFAULT 'any';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN target_event_ids TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN target_event_categories TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN boost_when_event_partner INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sponsor_ad_campaigns ADD COLUMN rotation_weight INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sponsor_ad_campaigns ADD COLUMN daily_impression_cap INTEGER;
ALTER TABLE sponsor_ad_campaigns ADD COLUMN context_note TEXT NOT NULL DEFAULT '';

-- @postgres
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS date_mode TEXT NOT NULL DEFAULT 'any';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS target_holiday_keys TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS target_moments TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS include_holiday_eve BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS specific_dates TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS target_audiences TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS target_counties TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS target_room_types TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS target_event_mode TEXT NOT NULL DEFAULT 'any';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS target_event_ids TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS target_event_categories TEXT NOT NULL DEFAULT '[]';
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS boost_when_event_partner BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS rotation_weight INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS daily_impression_cap INTEGER;
ALTER TABLE sponsor_ad_campaigns ADD COLUMN IF NOT EXISTS context_note TEXT NOT NULL DEFAULT '';
