-- Add sponsors, time-aware ad campaigns, and aggregate daily ad stats tables.
-- Shared SQLite and PostgreSQL migration.

-- @sqlite
CREATE TABLE IF NOT EXISTS sponsors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Other',
  tier TEXT NOT NULL DEFAULT 'community',
  logo_url TEXT,
  banner_image_url TEXT,
  website_url TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  county TEXT NOT NULL DEFAULT '',
  accent_color TEXT NOT NULL DEFAULT '#059669',
  show_on_centre_page INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS sponsors_active_order_idx ON sponsors (is_active, show_on_centre_page, sort_order);

CREATE TABLE IF NOT EXISTS sponsor_ad_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sponsor_id INTEGER NOT NULL REFERENCES sponsors(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  headline TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  cta_label TEXT NOT NULL DEFAULT 'Learn more',
  target_url TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  placement TEXT NOT NULL DEFAULT 'banner',
  daypart TEXT NOT NULL DEFAULT 'all_day',
  start_minute INTEGER,
  end_minute INTEGER,
  days_of_week TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
  target_channel_slugs TEXT NOT NULL DEFAULT '[]',
  priority INTEGER NOT NULL DEFAULT 50,
  start_date TEXT,
  end_date TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS sponsor_ad_campaigns_sponsor_idx ON sponsor_ad_campaigns (sponsor_id);
CREATE INDEX IF NOT EXISTS sponsor_ad_campaigns_active_idx ON sponsor_ad_campaigns (is_active, placement, daypart);

CREATE TABLE IF NOT EXISTS ad_daily_stats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id INTEGER NOT NULL REFERENCES sponsor_ad_campaigns(id) ON DELETE CASCADE,
  stat_date TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS ad_daily_stats_campaign_date_idx ON ad_daily_stats (campaign_id, stat_date);

-- @postgres
CREATE TABLE IF NOT EXISTS sponsors (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Other',
  tier TEXT NOT NULL DEFAULT 'community',
  logo_url TEXT,
  banner_image_url TEXT,
  website_url TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  county TEXT NOT NULL DEFAULT '',
  accent_color TEXT NOT NULL DEFAULT '#059669',
  show_on_centre_page BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS sponsors_active_order_idx ON sponsors (is_active, show_on_centre_page, sort_order);

CREATE TABLE IF NOT EXISTS sponsor_ad_campaigns (
  id SERIAL PRIMARY KEY,
  sponsor_id INTEGER NOT NULL REFERENCES sponsors(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  headline TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  cta_label TEXT NOT NULL DEFAULT 'Learn more',
  target_url TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  placement TEXT NOT NULL DEFAULT 'banner',
  daypart TEXT NOT NULL DEFAULT 'all_day',
  start_minute INTEGER,
  end_minute INTEGER,
  days_of_week TEXT NOT NULL DEFAULT '[0,1,2,3,4,5,6]',
  target_channel_slugs TEXT NOT NULL DEFAULT '[]',
  priority INTEGER NOT NULL DEFAULT 50,
  start_date TEXT,
  end_date TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS sponsor_ad_campaigns_sponsor_idx ON sponsor_ad_campaigns (sponsor_id);
CREATE INDEX IF NOT EXISTS sponsor_ad_campaigns_active_idx ON sponsor_ad_campaigns (is_active, placement, daypart);

CREATE TABLE IF NOT EXISTS ad_daily_stats (
  id SERIAL PRIMARY KEY,
  campaign_id INTEGER NOT NULL REFERENCES sponsor_ad_campaigns(id) ON DELETE CASCADE,
  stat_date TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS ad_daily_stats_campaign_date_idx ON ad_daily_stats (campaign_id, stat_date);
