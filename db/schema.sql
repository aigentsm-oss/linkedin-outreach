-- LinkedIn fleet schema (Postgres: Neon, Supabase, or PGlite for local tests).
-- Idempotent: safe to run on every deploy.

CREATE TABLE IF NOT EXISTS profiles (
  id                   SERIAL PRIMARY KEY,
  slug                 TEXT UNIQUE NOT NULL,
  name                 TEXT NOT NULL,
  sells                TEXT DEFAULT '',
  audience             TEXT DEFAULT '',
  themes               TEXT[] NOT NULL DEFAULT '{}',   -- 3-4 owned themes
  timezone             TEXT DEFAULT 'UTC',
  voice                TEXT DEFAULT '',                -- full voice.md text
  score                INT,                            -- latest li-profile score /100
  outreach_unlock      INT NOT NULL DEFAULT 70,        -- outreach locked below this score
  daily_invite_cap     INT NOT NULL DEFAULT 20,        -- core li-dm limit
  weekly_post_target   INT NOT NULL DEFAULT 4,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS linkedin_url TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bni_member BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bni_url TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS chapter TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS onboarding TEXT NOT NULL DEFAULT 'active';
-- Strategy card written by the connect scan: sells, network, wants, gap categories, angle map. The owner approves it.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS strategy JSONB NOT NULL DEFAULT '{}';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS card_status TEXT NOT NULL DEFAULT 'none'
  CHECK (card_status IN ('none','draft','approved'));

CREATE TABLE IF NOT EXISTS profile_audits (
  id          SERIAL PRIMARY KEY,
  profile_id  INT NOT NULL REFERENCES profiles(id),
  score       INT NOT NULL,
  breakdown   JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Rewrites li-profile proposes (headline, about, experience, featured, banner).
CREATE TABLE IF NOT EXISTS profile_versions (
  id           SERIAL PRIMARY KEY,
  profile_id   INT NOT NULL REFERENCES profiles(id),
  section      TEXT NOT NULL,
  before_text  TEXT DEFAULT '',
  after_text   TEXT NOT NULL,
  approval     TEXT NOT NULL DEFAULT 'pending' CHECK (approval IN ('pending','approved','rejected')),
  applied_at   TIMESTAMPTZ,                            -- user marked it applied on LinkedIn
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The user's outreach database. Nobody outside this table is ever contacted.
CREATE TABLE IF NOT EXISTS prospects (
  id                 SERIAL PRIMARY KEY,
  url_norm           TEXT UNIQUE NOT NULL,             -- normalised LinkedIn URL: THE overlap guard
  url                TEXT NOT NULL,
  name               TEXT DEFAULT '',
  company            TEXT DEFAULT '',
  company_norm       TEXT DEFAULT '',
  role               TEXT DEFAULT '',
  hook               TEXT DEFAULT '',                  -- reason to reach out now (li-dm requires one)
  extra              JSONB NOT NULL DEFAULT '{}',
  source             TEXT DEFAULT '',
  owner_profile_id   INT REFERENCES profiles(id),
  claim_expires_at   TIMESTAMPTZ,                      -- lease while status = 'claimed'
  status             TEXT NOT NULL DEFAULT 'new'
                     CHECK (status IN ('new','claimed','drafted','invited','connected','messaged','replied','closed','stopped')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS prospects_owner_idx   ON prospects(owner_profile_id, status);
CREATE INDEX IF NOT EXISTS prospects_company_idx ON prospects(company_norm);
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS followed_at TIMESTAMPTZ;
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS connected_at TIMESTAMPTZ;
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ;
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS meeting_at TIMESTAMPTZ;
-- Discovery by LinkedIn search: where the person is, what field they work in, and which sender found them.
-- A connection request needs match_status = 'matched' (name and company seen on the real profile).
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS country TEXT DEFAULT '';
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS industry TEXT DEFAULT '';
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS match_status TEXT NOT NULL DEFAULT 'unchecked'
  CHECK (match_status IN ('unchecked','matched','mismatch'));
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS match_note TEXT DEFAULT '';
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS found_for_profile_id INT REFERENCES profiles(id);
-- The shared pool: every person waiting to be picked is a row with status 'new' and no owner. batch_label names the import.
-- A person with no LinkedIn link yet has url_norm 'nourl:<name>|<company>' and is never handed out until a worker links a real profile.
ALTER TABLE prospects ADD COLUMN IF NOT EXISTS batch_label TEXT DEFAULT '';

-- One profile per company, decided by primary-key arbitration so two profiles
-- claiming at the same instant cannot both win the same company.
CREATE TABLE IF NOT EXISTS company_owners (
  company_norm  TEXT PRIMARY KEY,
  profile_id    INT NOT NULL REFERENCES profiles(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS drafts (
  id               SERIAL PRIMARY KEY,
  profile_id       INT NOT NULL REFERENCES profiles(id),
  prospect_id      INT NOT NULL REFERENCES prospects(id),   -- database-only: no prospect, no draft
  kind             TEXT NOT NULL CHECK (kind IN ('invite','dm1','fu1','fu2')),
  body             TEXT NOT NULL,
  humanizer_score  NUMERIC,
  approval         TEXT NOT NULL DEFAULT 'pending' CHECK (approval IN ('pending','approved','rejected')),
  reject_reason    TEXT,
  due_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at      TIMESTAMPTZ,
  sent_at          TIMESTAMPTZ,                              -- user clicked "Mark sent"
  idem_key         TEXT UNIQUE,                              -- idempotent re-queue
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (prospect_id, kind)                                 -- one invite / dm1 / fu1 / fu2 per person, ever
);
-- Typo engine (owner setting, off by default): when it touched a message, the text as the machine wrote it and the list of changes are kept for the reviewer.
ALTER TABLE drafts ADD COLUMN IF NOT EXISTS body_original TEXT;
ALTER TABLE drafts ADD COLUMN IF NOT EXISTS typo_changes JSONB;
CREATE INDEX IF NOT EXISTS drafts_queue_idx ON drafts(approval, profile_id);
-- send_at: the randomised moment the worker may send this (inside the prospect's business hours, spaced from every other sender).
-- angle_category: which industry angle from the sender's strategy card the first message carries.
ALTER TABLE drafts ADD COLUMN IF NOT EXISTS send_at TIMESTAMPTZ;
ALTER TABLE drafts ADD COLUMN IF NOT EXISTS angle_category TEXT;

CREATE TABLE IF NOT EXISTS posts (
  id               SERIAL PRIMARY KEY,
  profile_id       INT NOT NULL REFERENCES profiles(id),
  theme            TEXT NOT NULL,
  theme_norm       TEXT NOT NULL,
  post_type        TEXT NOT NULL CHECK (post_type IN ('proof','opinion','teach','story','offer','carousel')),
  hook_id          INT,
  body             TEXT NOT NULL,
  first_line       TEXT NOT NULL,
  first_comment    TEXT DEFAULT '',
  humanizer_score  NUMERIC,
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('idea','pending','approved','posted','measured','rejected')),
  reject_reason    TEXT,
  slot_at          TIMESTAMPTZ,
  approved_at      TIMESTAMPTZ,
  posted_at        TIMESTAMPTZ,
  post_url         TEXT,
  metrics          JSONB NOT NULL DEFAULT '{}',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS posts_profile_idx ON posts(profile_id, status);

-- Comments and replies the user will post by hand (li-comment, li-reply).
CREATE TABLE IF NOT EXISTS engagements (
  id               SERIAL PRIMARY KEY,
  profile_id       INT NOT NULL REFERENCES profiles(id),
  kind             TEXT NOT NULL CHECK (kind IN ('comment','reply')),
  target_author    TEXT DEFAULT '',
  target_ref       TEXT DEFAULT '',
  body             TEXT NOT NULL,
  humanizer_score  NUMERIC,
  approval         TEXT NOT NULL DEFAULT 'pending' CHECK (approval IN ('pending','approved','rejected')),
  sent_at          TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS events (
  id          SERIAL PRIMARY KEY,
  profile_id  INT REFERENCES profiles(id),
  kind        TEXT NOT NULL,
  detail      JSONB NOT NULL DEFAULT '{}',
  at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS profile_stats (
  id                  SERIAL PRIMARY KEY,
  profile_id          INT NOT NULL REFERENCES profiles(id),
  profile_views       INT,
  post_impressions    INT,
  search_appearances  INT,
  followers           INT,
  taken_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS profile_stats_idx ON profile_stats(profile_id, taken_at);

CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL,
  set_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per sender per provider. The owner asks for a connection in the dashboard; the worker
-- verifies it in the owner's own signed-in browser and reports back. No passwords are ever stored.
CREATE TABLE IF NOT EXISTS connected_accounts (
  id               SERIAL PRIMARY KEY,
  profile_id       INT NOT NULL REFERENCES profiles(id),
  provider         TEXT NOT NULL CHECK (provider IN ('linkedin','bni')),
  status           TEXT NOT NULL DEFAULT 'not_connected'
                   CHECK (status IN ('not_connected','pending','connected','needs_signin')),
  account_url      TEXT,
  note             TEXT DEFAULT '',
  requested_at     TIMESTAMPTZ,
  last_checked_at  TIMESTAMPTZ,
  UNIQUE (profile_id, provider)
);

-- A prospect's reply and the answer the OWNER writes. The AI never writes `body`: only the signed-in dashboard door can.
-- Flow: awaiting_human (reply seen) -> ready (owner pressed Save) -> sent (worker sent it) | failed (owner can Save again).
CREATE TABLE IF NOT EXISTS replies (
  id            SERIAL PRIMARY KEY,
  prospect_id   INT NOT NULL REFERENCES prospects(id),
  profile_id    INT NOT NULL REFERENCES profiles(id),
  inbound_text  TEXT NOT NULL DEFAULT '',
  body          TEXT,
  status        TEXT NOT NULL DEFAULT 'awaiting_human'
                CHECK (status IN ('awaiting_human','ready','sent','failed','dismissed')),
  fail_note     TEXT DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ready_at      TIMESTAMPTZ,
  sent_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS replies_open_idx ON replies(profile_id, status);

-- One row per agent run. Workers (one per sender) and the orchestrator/review agents report here; the Team page reads it.
CREATE TABLE IF NOT EXISTS agent_reports (
  id          SERIAL PRIMARY KEY,
  profile_id  INT REFERENCES profiles(id),              -- NULL for the orchestrator and review agents
  agent       TEXT NOT NULL DEFAULT 'worker' CHECK (agent IN ('worker','orchestrator','review')),
  task        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL CHECK (status IN ('ok','failed','needs_signin','skipped')),
  counts      JSONB NOT NULL DEFAULT '{}',
  error       TEXT DEFAULT '',
  at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agent_reports_idx ON agent_reports(profile_id, agent, at);

-- Image bank: every picture belongs to exactly one profile. Nobody else can pick it, and a picture is used once.
CREATE TABLE IF NOT EXISTS profile_images (
  id           SERIAL PRIMARY KEY,
  profile_id   INT NOT NULL REFERENCES profiles(id),
  name         TEXT NOT NULL DEFAULT '',
  mime         TEXT NOT NULL,
  bytes        INT NOT NULL,
  sha          TEXT NOT NULL,                            -- the same picture cannot be added twice to one profile
  data         BYTEA NOT NULL,
  note         TEXT NOT NULL DEFAULT '',
  used_post_id INT REFERENCES posts(id),
  used_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (profile_id, sha)
);
CREATE INDEX IF NOT EXISTS profile_images_idx ON profile_images(profile_id, used_at);
ALTER TABLE profile_images ENABLE ROW LEVEL SECURITY;

-- Row-level security with no policies: on Supabase this shuts the public API (anon / authenticated
-- keys) out of every table. The dashboard connects with the database role, which bypasses RLS.
-- Prospect names and companies are personal data and must never be readable through the API.
ALTER TABLE profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile_audits    ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile_versions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE prospects         ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_owners    ENABLE ROW LEVEL SECURITY;
ALTER TABLE drafts            ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts             ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagements       ENABLE ROW LEVEL SECURITY;
ALTER TABLE events            ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings          ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile_stats      ENABLE ROW LEVEL SECURITY;
ALTER TABLE connected_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE replies            ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_reports      ENABLE ROW LEVEL SECURITY;
