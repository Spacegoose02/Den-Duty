import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Row = Record<string, unknown>;

// Each entry runs once, in order. Never edit a shipped migration; append a new one.
export const MIGRATIONS: string[] = [
  `
  -- ---------- people and sign-in (same shape as Nighttime Ninja) ----------
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    name TEXT NOT NULL,
    username TEXT COLLATE NOCASE,
    google_sub TEXT UNIQUE,
    password_hash TEXT,
    totp_secret TEXT,
    totp_enabled INTEGER NOT NULL DEFAULT 0,
    totp_last_step INTEGER,
    avatar TEXT NOT NULL DEFAULT 'classic',
    theme TEXT NOT NULL DEFAULT 'sunny',
    is_admin INTEGER NOT NULL DEFAULT 0,
    disabled INTEGER NOT NULL DEFAULT 0,
    last_home_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE UNIQUE INDEX users_username ON users(username);
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    user_agent TEXT,
    ip TEXT,
    method TEXT,
    last_seen_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE recovery_codes (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    used_at TEXT,
    PRIMARY KEY (user_id, code_hash)
  );
  CREATE TABLE mfa_tickets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    method TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE passkeys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key BLOB NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_used_at TEXT
  );
  CREATE INDEX passkeys_user ON passkeys(user_id);
  CREATE TABLE webauthn_challenges (
    id TEXT PRIMARY KEY,
    challenge TEXT NOT NULL,
    user_id TEXT,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE server_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- ---------- homes ----------
  CREATE TABLE homes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    join_code TEXT NOT NULL UNIQUE,
    points_name TEXT NOT NULL DEFAULT 'Shinies',
    points_icon TEXT NOT NULL DEFAULT '✨',
    timezone TEXT NOT NULL DEFAULT 'UTC',
    week_start INTEGER NOT NULL DEFAULT 0 CHECK (week_start IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- Everyone in a home. Parents are linked to a user account; kids have no account and sign in on a family tablet.
  CREATE TABLE members (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('parent', 'kid')),
    name TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT 'classic',
    color TEXT NOT NULL DEFAULT '#2f9e6e',
    pin_hash TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((role = 'parent') = (user_id IS NOT NULL))
  );
  CREATE UNIQUE INDEX members_home_user ON members(home_id, user_id);
  CREATE INDEX members_home ON members(home_id, role);
  -- Pairing codes sign a tablet in as a parent (kind 'user') or set it up as the family tablet (kind 'device').
  CREATE TABLE pair_codes (
    code TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'user' CHECK (kind IN ('user', 'device')),
    home_id TEXT REFERENCES homes(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );
  -- Family tablets: signed in to a home, not a person. Kids pick their avatar on them.
  CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    last_seen_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE kid_sessions (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE api_tokens (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    last_used_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- ---------- chores ----------
  CREATE TABLE chores (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '⭐',
    points INTEGER NOT NULL DEFAULT 1 CHECK (points >= 0),
    schedule TEXT NOT NULL CHECK (schedule IN ('daily', 'weekly', 'once')),
    weekdays TEXT NOT NULL DEFAULT '[]',
    due_date TEXT,
    start_date TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX chores_home ON chores(home_id, active);
  CREATE TABLE chore_assignments (
    chore_id TEXT NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    PRIMARY KEY (chore_id, member_id)
  );
  -- One row per kid per day a chore is due. Title, icon and points are copied so history survives edits.
  CREATE TABLE chore_instances (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    chore_id TEXT REFERENCES chores(id) ON DELETE SET NULL,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    title TEXT NOT NULL,
    icon TEXT NOT NULL,
    points INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'approved', 'rejected')),
    submitted_at TEXT,
    reviewed_at TEXT,
    reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (chore_id, member_id, date)
  );
  CREATE INDEX chore_instances_member ON chore_instances(member_id, date);
  CREATE INDEX chore_instances_review ON chore_instances(home_id, status);

  -- ---------- points and goals ----------
  CREATE TABLE goals (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    target_points INTEGER NOT NULL CHECK (target_points > 0),
    reward TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed')),
    redeemed_at TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX goals_member ON goals(member_id, status);
  -- Append-only: every point a kid earns or spends is one row. Balances are sums. Mistakes are fixed with a new
  -- row, never by editing. "by" columns have no foreign keys on purpose, so deleting a parent can't rewrite history.
  CREATE TABLE points_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('chore', 'bonus', 'adjust', 'redeem', 'reversal')),
    reason TEXT NOT NULL,
    -- The day it counts for, in the home's time zone (a chore's own date, otherwise the day it was written).
    date TEXT NOT NULL,
    instance_id TEXT,
    goal_id TEXT,
    by_user_id TEXT,
    by_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX points_ledger_member ON points_ledger(member_id, date);
  CREATE TRIGGER points_ledger_no_update BEFORE UPDATE ON points_ledger
  BEGIN SELECT RAISE(ABORT, 'points_ledger is append-only'); END;
  -- Rows only disappear when their kid or home is deleted (the cascade removes the parent row first).
  CREATE TRIGGER points_ledger_no_delete BEFORE DELETE ON points_ledger
  WHEN EXISTS (SELECT 1 FROM members WHERE id = OLD.member_id) AND EXISTS (SELECT 1 FROM homes WHERE id = OLD.home_id)
  BEGIN SELECT RAISE(ABORT, 'points_ledger is append-only'); END;
  `,
  // Themes: one per home, an optional one per kid, and parents can follow the home's ('home').
  `
  ALTER TABLE homes ADD COLUMN theme TEXT NOT NULL DEFAULT 'sunny';
  ALTER TABLE members ADD COLUMN theme TEXT;
  UPDATE users SET theme = 'home' WHERE theme = 'sunny';
  `,
  // Phase 2: kanban "doing", bonus chores, penalties setting, quick rewards and reward votes.
  `
  ALTER TABLE chore_instances ADD COLUMN started_at TEXT;
  -- Bonus chores aren't handed out; kids opt in. 'each' lets every eligible kid do it, 'one' only the first to claim it.
  ALTER TABLE chores ADD COLUMN bonus INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE chores ADD COLUMN claim_limit TEXT NOT NULL DEFAULT 'each' CHECK (claim_limit IN ('each', 'one'));
  -- Penalties stop at zero unless a parent allows going below.
  ALTER TABLE homes ADD COLUMN allow_negative INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE quick_rewards (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '🌟',
    amount INTEGER NOT NULL CHECK (amount > 0),
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  INSERT INTO quick_rewards (id, home_id, title, icon, amount, position)
    SELECT lower(hex(randomblob(16))), h.id, d.title, d.icon, d.amount, d.position FROM homes h,
    (SELECT 'Great attitude' AS title, '🌟' AS icon, 2 AS amount, 0 AS position
      UNION ALL SELECT 'Helped someone', '🤝', 3, 1
      UNION ALL SELECT 'Tried something hard', '🧠', 2, 2
      UNION ALL SELECT 'Ready on time', '🎒', 1, 3) d;
  -- Parents propose rewards, kids vote, parents pick.
  CREATE TABLE polls (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    winner_option_id TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    closed_at TEXT
  );
  CREATE TABLE poll_options (
    id TEXT PRIMARY KEY,
    poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '🎁',
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE poll_votes (
    poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    option_id TEXT NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
    voted_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (poll_id, member_id)
  );
  `,
  // Phase 4: therapy tracking per kid (parents only unless they share goals with the kid), and the parents' honey-do board.
  `
  ALTER TABLE members ADD COLUMN therapy_kid_visible INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE therapy_appointments (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'other',
    title TEXT NOT NULL,
    provider TEXT,
    location TEXT,
    -- Local wall-clock time in the home's time zone, 'YYYY-MM-DDTHH:MM'.
    starts_at TEXT NOT NULL,
    duration_minutes INTEGER,
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'done', 'cancelled', 'missed')),
    notes TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX therapy_appointments_member ON therapy_appointments(member_id, starts_at);
  CREATE TABLE therapy_goals (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    area TEXT NOT NULL DEFAULT 'development',
    title TEXT NOT NULL,
    description TEXT,
    target_date TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'met', 'paused')),
    progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    met_at TEXT
  );
  CREATE INDEX therapy_goals_member ON therapy_goals(member_id, status);
  -- Progress notes. A note with a progress value is also the goal's progress history (for its chart).
  CREATE TABLE therapy_notes (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    goal_id TEXT REFERENCES therapy_goals(id) ON DELETE CASCADE,
    appointment_id TEXT REFERENCES therapy_appointments(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    progress INTEGER CHECK (progress BETWEEN 0 AND 100),
    date TEXT NOT NULL,
    by_name TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX therapy_notes_member ON therapy_notes(member_id, date);
  CREATE TABLE honeydo (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    notes TEXT,
    assignee_id TEXT REFERENCES members(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
    due_date TEXT,
    position REAL NOT NULL DEFAULT 0,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    done_at TEXT
  );
  CREATE INDEX honeydo_home ON honeydo(home_id, status, position);
  `,
  // Home Assistant: tokens that can only read, or also act; events HA can poll or receive by webhook.
  `
  ALTER TABLE api_tokens ADD COLUMN scope TEXT NOT NULL DEFAULT 'read' CHECK (scope IN ('read', 'control'));
  ALTER TABLE homes ADD COLUMN ha_webhook_url TEXT;
  CREATE TABLE events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    member_id TEXT,
    data TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX events_home ON events(home_id, id);
  `,
  // Generic OpenID Connect and reverse-proxy (forward-auth) sign-in.
  `
  ALTER TABLE users ADD COLUMN oidc_sub TEXT;
  ALTER TABLE users ADD COLUMN forward_user TEXT COLLATE NOCASE;
  CREATE UNIQUE INDEX users_oidc_sub ON users(oidc_sub);
  CREATE UNIQUE INDEX users_forward_user ON users(forward_user);
  `,
  // Calendars: secret ICS links out (per home and per kid), and ICS feeds in (school lunch, meal plans...).
  `
  ALTER TABLE homes ADD COLUMN calendar_token TEXT;
  ALTER TABLE members ADD COLUMN calendar_token TEXT;
  CREATE UNIQUE INDEX homes_calendar_token ON homes(calendar_token);
  CREATE UNIQUE INDEX members_calendar_token ON members(calendar_token);
  CREATE TABLE calendar_feeds (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('lunch', 'meals', 'school', 'other')),
    show_kids INTEGER NOT NULL DEFAULT 1,
    events TEXT NOT NULL DEFAULT '[]',
    fetched_at TEXT,
    error TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,
  // AI suggestions: off until a parent turns them on and pastes their own API key (stored encrypted).
  `
  ALTER TABLE homes ADD COLUMN ai_enabled INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE homes ADD COLUMN ai_key TEXT;
  ALTER TABLE homes ADD COLUMN ai_model TEXT;
  `,
  // Ages: a birthdate per kid (age updates itself) and picture-first screens for kids who don't read yet.
  `
  ALTER TABLE members ADD COLUMN birthdate TEXT;
  ALTER TABLE members ADD COLUMN picture_mode TEXT NOT NULL DEFAULT 'auto' CHECK (picture_mode IN ('auto', 'on', 'off'));
  `,
  // Therapy goals can earn points: some for each practice/progress note, and a bonus (paid once) when the goal is met.
  `
  ALTER TABLE therapy_goals ADD COLUMN reward_step INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE therapy_goals ADD COLUMN reward_met INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE therapy_goals ADD COLUMN reward_met_paid INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE therapy_notes ADD COLUMN awarded INTEGER NOT NULL DEFAULT 0;
  `,
  // AI therapy helpers: one daily tip per kid per area, cached so it isn't regenerated on every load.
  `
  CREATE TABLE ai_tips (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    area TEXT NOT NULL CHECK (area IN ('speech', 'ot')),
    date TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (member_id, area, date)
  );
  `,
  // Den Duty: the honey-do board becomes room boards, one per kid (a raccoon's den is their room). Cards without a kid
  // stay as the parents' own to-do list, so existing honey-do cards keep working.
  `
  ALTER TABLE honeydo ADD COLUMN kid_id TEXT REFERENCES members(id) ON DELETE CASCADE;
  ALTER TABLE honeydo ADD COLUMN icon TEXT;
  ALTER TABLE honeydo ADD COLUMN points INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE honeydo ADD COLUMN repeat_daily INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE honeydo ADD COLUMN done_date TEXT;
  ALTER TABLE honeydo ADD COLUMN paid_at TEXT;
  CREATE INDEX honeydo_kid ON honeydo(kid_id, status);
  `,
  // Per-kid switches (pages off, Doctors sections off) and the "Ask AI" history in Doctors.
  `
  ALTER TABLE members ADD COLUMN pages_off TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE members ADD COLUMN doctor_areas_off TEXT NOT NULL DEFAULT '[]';
  CREATE TABLE ai_questions (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX ai_questions_member ON ai_questions(member_id, created_at);
  `,
  // Parent Duty: the room board becomes parents' to-dos per kid. Kids' room cards turn into regular chores in a new
  // "room" category (daily cards stay daily, one-offs become one-time chores), so nothing is lost and kids keep them.
  `
  ALTER TABLE chores ADD COLUMN category TEXT;
  INSERT INTO chores (id, home_id, title, icon, points, schedule, weekdays, due_date, start_date, created_by, category)
    SELECT id, home_id, title, COALESCE(icon, '🧹'), points, CASE WHEN repeat_daily = 1 THEN 'daily' ELSE 'once' END, '[]',
      CASE WHEN repeat_daily = 1 THEN NULL ELSE date('now') END, date('now'), created_by, 'room'
    FROM honeydo WHERE kid_id IS NOT NULL;
  INSERT INTO chore_assignments (chore_id, member_id) SELECT id, kid_id FROM honeydo WHERE kid_id IS NOT NULL;
  DELETE FROM honeydo WHERE kid_id IS NOT NULL;
  `,
  // Time-outs: what's paused ("No Roblox"), why, and from when until when. Parents can let a kid buy time back with
  // points (a price per hour or per day, up to a cap); the kid asks and a parent approves before any points move.
  `
  CREATE TABLE timeouts (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    what TEXT NOT NULL,
    reason TEXT,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    ended_at TEXT,
    buy_unit TEXT CHECK (buy_unit IN ('hour', 'day')),
    buy_price INTEGER,
    buy_max_minutes INTEGER,
    bought_minutes INTEGER NOT NULL DEFAULT 0,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX timeouts_member ON timeouts(member_id, ends_at);
  CREATE TABLE timeout_requests (
    id TEXT PRIMARY KEY,
    timeout_id TEXT NOT NULL REFERENCES timeouts(id) ON DELETE CASCADE,
    units INTEGER NOT NULL,
    minutes INTEGER NOT NULL,
    points INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied', 'cancelled')),
    decided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    decided_at TEXT
  );
  CREATE INDEX timeout_requests_timeout ON timeout_requests(timeout_id, status);
  `,
  // The daily "your den" message on each kid's screen, written once per kid per day. The text keeps a {name}
  // placeholder: names are never sent to the AI, they're filled in here.
  `
  CREATE TABLE room_messages (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    text TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('ai', 'builtin')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (member_id, date)
  );
  `,
  // Doctors goals can have a practice schedule (weekdays with an optional time, or one date). Ticking a scheduled
  // practice off writes a practice note for that day. Daily practice ideas (speech, OT, anger) can be switched off per
  // kid; the anger idea starts off. The tips cache learns the new 'anger' area (SQLite can't change a CHECK in place).
  `
  ALTER TABLE therapy_goals ADD COLUMN practice_schedule TEXT CHECK (practice_schedule IN ('weekly', 'once'));
  ALTER TABLE therapy_goals ADD COLUMN practice_weekdays TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE therapy_goals ADD COLUMN practice_date TEXT;
  ALTER TABLE therapy_goals ADD COLUMN practice_time TEXT;
  ALTER TABLE therapy_notes ADD COLUMN practice INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX therapy_notes_goal ON therapy_notes(goal_id, date);
  ALTER TABLE members ADD COLUMN ideas_off TEXT NOT NULL DEFAULT '["anger"]';
  CREATE TABLE ai_tips_v2 (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    area TEXT NOT NULL CHECK (area IN ('speech', 'ot', 'anger')),
    date TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (member_id, area, date)
  );
  INSERT INTO ai_tips_v2 SELECT member_id, home_id, area, date, data, created_at FROM ai_tips;
  DROP TABLE ai_tips;
  ALTER TABLE ai_tips_v2 RENAME TO ai_tips;
  `,
  // The family wall: the family tablet's home page. Settings are one JSON blob per home (landing page, night dimming,
  // and what a shared wall may show). Empty means the defaults in routes/wall.ts.
  `
  ALTER TABLE homes ADD COLUMN wall_settings TEXT NOT NULL DEFAULT '{}';
  `,
  // Per-kid AI master switch (on by default): off means no AI requests about that kid at all.
  `
  ALTER TABLE members ADD COLUMN ai_off INTEGER NOT NULL DEFAULT 0;
  `,
  // Helpdesk: a kid asks a grown-up for help. A yes becomes a card on that kid's Parent Duty board (duty_id).
  `
  CREATE TABLE helpdesk_requests (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    text TEXT,
    due_date TEXT,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'approved', 'denied', 'cancelled')),
    note TEXT,
    duty_id TEXT REFERENCES honeydo(id) ON DELETE SET NULL,
    decided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    decided_at TEXT
  );
  CREATE INDEX helpdesk_member ON helpdesk_requests(member_id, status);
  ALTER TABLE homes ADD COLUMN helpdesk_max_open INTEGER NOT NULL DEFAULT 3;
  `,
  // Closing Helpdesk tickets at any stage (by a parent, or the kid's "All set, thanks!"). Closed ones move to history.
  `
  ALTER TABLE helpdesk_requests ADD COLUMN closed_at TEXT;
  ALTER TABLE helpdesk_requests ADD COLUMN close_note TEXT;
  ALTER TABLE helpdesk_requests ADD COLUMN closed_by_kid INTEGER NOT NULL DEFAULT 0;
  `,
  // Parents' reminders ("call to book Ava's dentist"): optional due date/time, kid tag and repeat. A repeating reminder
  // moves to its next date when ticked. appt_kind marks a "make an appointment" reminder (it can become one).
  `
  CREATE TABLE reminders (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    notes TEXT,
    kid_id TEXT REFERENCES members(id) ON DELETE SET NULL,
    due_date TEXT,
    due_time TEXT,
    repeat_every INTEGER,
    repeat_unit TEXT CHECK (repeat_unit IN ('day', 'week', 'month', 'year')),
    appt_kind TEXT,
    done_at TEXT,
    last_done_at TEXT,
    times_done INTEGER NOT NULL DEFAULT 0,
    notified_for TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX reminders_home ON reminders(home_id, done_at, due_date);
  `,
  // One day of a practice schedule changed on its own: skipped, or moved to another date/time. "date" is the day it
  // was originally scheduled (the occurrence); the rest of the schedule is untouched.
  `
  CREATE TABLE practice_exceptions (
    goal_id TEXT NOT NULL REFERENCES therapy_goals(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('skip', 'move')),
    new_date TEXT,
    new_time TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (goal_id, date)
  );
  `,
  // Closing Parent Duty cards: a closed card leaves the board for its history (done or not). Done cards that had
  // already dropped off the board (older than 30 days) start out in history.
  `
  ALTER TABLE honeydo ADD COLUMN closed_at TEXT;
  ALTER TABLE honeydo ADD COLUMN close_note TEXT;
  ALTER TABLE honeydo ADD COLUMN closed_by TEXT REFERENCES users(id) ON DELETE SET NULL;
  UPDATE honeydo SET closed_at = done_at WHERE status = 'done' AND done_at <= datetime('now', '-30 days');
  CREATE INDEX honeydo_closed ON honeydo(home_id, closed_at);
  `,
  // The weekly chore archive: one frozen row per kid per finished week, so weeks can be looked back on and compared
  // even after chores are edited or removed. A week stays open (final = 0) for 7 days after it ends to catch late approvals.
  `
  CREATE TABLE week_archive (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    week_start TEXT NOT NULL,
    week_end TEXT NOT NULL,
    points INTEGER NOT NULL,
    done INTEGER NOT NULL,
    due INTEGER NOT NULL,
    bonus_done INTEGER NOT NULL,
    perfect_days INTEGER NOT NULL,
    streak INTEGER NOT NULL,
    penalties INTEGER NOT NULL,
    spent INTEGER NOT NULL,
    rewards INTEGER NOT NULL,
    balance INTEGER NOT NULL,
    chores TEXT NOT NULL DEFAULT '[]',
    days TEXT NOT NULL DEFAULT '[]',
    final INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (member_id, week_start)
  );
  CREATE INDEX week_archive_home ON week_archive(home_id, week_start);
  `,
  // The rewards shop: parents stock it, kids spend their points, a parent hands the reward over (or refunds it).
  // Orders copy the title, icon and price so they still read right after the item is changed or removed.
  `
  CREATE TABLE shop_items (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '🎁',
    price INTEGER NOT NULL CHECK (price > 0),
    -- NULL means as many as they like.
    stock INTEGER CHECK (stock IS NULL OR stock >= 0),
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE shop_orders (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    item_id TEXT REFERENCES shop_items(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    icon TEXT NOT NULL,
    price INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'given', 'refunded')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    closed_at TEXT,
    closed_by TEXT
  );
  CREATE INDEX shop_orders_home ON shop_orders(home_id, status);
  `,
  // Family team goals: every kid's earned points (from when the goal was set) fill one shared goal. Nothing is spent.
  `
  CREATE TABLE team_goals (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '🏕️',
    target INTEGER NOT NULL CHECK (target > 0),
    reward TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done')),
    reached_at TEXT,
    done_at TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX team_goals_home ON team_goals(home_id, status);
  `,
  // Surprise bonus chores: on some days a kid finds a gift box that turns one of today's bonus chores into double points.
  `
  ALTER TABLE homes ADD COLUMN surprise TEXT NOT NULL DEFAULT 'off' CHECK (surprise IN ('off', 'sometimes', 'often', 'daily'));
  ALTER TABLE chore_instances ADD COLUMN surprise INTEGER NOT NULL DEFAULT 0;
  `,
  // Photo proof and cheers: a chore can ask for a photo when it's marked done, and a parent can send a cheer with the approval.
  // Photos are files in the data folder (photos/<home>/), kept for 30 days.
  `
  ALTER TABLE chores ADD COLUMN photo INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE chore_instances ADD COLUMN needs_photo INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE chore_instances ADD COLUMN photo TEXT;
  ALTER TABLE chore_instances ADD COLUMN cheer TEXT;
  `,
  // LootDen link: a time-out can lock the kid's games in LootDen (all of them, or just Roblox), a shop reward can be
  // game time LootDen hands out by itself, and the family wall can show LootDen's Now Playing, screenshots and game night.
  `
  ALTER TABLE timeouts ADD COLUMN games TEXT CHECK (games IN ('all', 'roblox'));
  ALTER TABLE shop_items ADD COLUMN game_minutes INTEGER CHECK (game_minutes IS NULL OR game_minutes BETWEEN 5 AND 600);
  ALTER TABLE shop_orders ADD COLUMN game_minutes INTEGER;
  ALTER TABLE homes ADD COLUMN lootden_url TEXT;
  ALTER TABLE homes ADD COLUMN lootden_token TEXT;
  `,
  // Doctors, the health side: a kid's health card (allergies, conditions, insurance), care team, vaccines, growth,
  // medicines with dose check-offs, a symptom / mood / behavior log, appointment prep and follow-up, kid practice mode
  // (picture steps and a timer, approved by a parent) and read-only links for a therapist. Parents only, like the rest.
  `
  CREATE TABLE health_profiles (
    member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    allergies TEXT,
    conditions TEXT,
    blood_type TEXT,
    insurance TEXT,
    insurance_member TEXT,
    insurance_group TEXT,
    emergency TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE care_team (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    role TEXT,
    phone TEXT,
    email TEXT,
    address TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX care_team_member ON care_team(member_id);
  CREATE TABLE vaccines (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    date TEXT NOT NULL,
    dose TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX vaccines_member ON vaccines(member_id, date);
  -- Stored metric (cm, kg); the app shows inches and pounds when a parent prefers.
  CREATE TABLE growth (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    height_cm REAL,
    weight_kg REAL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX growth_member ON growth(member_id, date);
  CREATE TABLE medications (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    dose TEXT,
    instructions TEXT,
    -- Dose times each day, e.g. ["08:00","19:30"]; empty with as_needed = 1 for "only when needed".
    times TEXT NOT NULL DEFAULT '[]',
    as_needed INTEGER NOT NULL DEFAULT 0,
    start_date TEXT,
    end_date TEXT,
    -- Doses left, counted down with each dose given; refill_at is when to remind (a parent reminder is made once).
    supply INTEGER,
    refill_at INTEGER,
    refill_reminded INTEGER NOT NULL DEFAULT 0,
    kid_can_mark INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX medications_member ON medications(member_id, active);
  -- One row per dose given or skipped. slot is the scheduled time ('08:00') or 'prn-<n>' for as-needed doses.
  CREATE TABLE med_doses (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    med_id TEXT NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    slot TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('given', 'skipped')),
    at TEXT NOT NULL DEFAULT (datetime('now')),
    by_name TEXT,
    by_kid INTEGER NOT NULL DEFAULT 0,
    note TEXT,
    UNIQUE (med_id, date, slot)
  );
  CREATE INDEX med_doses_member ON med_doses(member_id, date);
  CREATE TABLE health_log (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('mood', 'symptom', 'behavior', 'sleep', 'other')),
    label TEXT NOT NULL,
    date TEXT NOT NULL,
    time TEXT,
    severity INTEGER CHECK (severity BETWEEN 1 AND 5),
    minutes INTEGER,
    trigger TEXT,
    note TEXT,
    by_name TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX health_log_member ON health_log(member_id, date);
  -- Appointment prep (questions to ask, ticked off at the visit) and follow-up (what the provider said).
  ALTER TABLE therapy_appointments ADD COLUMN questions TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE therapy_appointments ADD COLUMN summary TEXT;
  -- Kid practice mode: picture steps and a timer on the kid's screen; "I did it!" waits for a parent.
  ALTER TABLE therapy_goals ADD COLUMN steps TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE therapy_goals ADD COLUMN practice_minutes INTEGER;
  ALTER TABLE therapy_goals ADD COLUMN kid_practice INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE practice_requests (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    goal_id TEXT NOT NULL REFERENCES therapy_goals(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    minutes INTEGER,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'approved', 'rejected')),
    note_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    closed_at TEXT
  );
  CREATE INDEX practice_requests_home ON practice_requests(home_id, status);
  -- Read-only links for a therapist or doctor: chosen goals (or all), optionally the log and medicines, and optionally
  -- a box to leave a progress note. Only the token's hash is stored.
  CREATE TABLE share_links (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    goal_ids TEXT,
    show_log INTEGER NOT NULL DEFAULT 0,
    show_meds INTEGER NOT NULL DEFAULT 0,
    allow_notes INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    last_seen_at TEXT,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX share_links_member ON share_links(member_id);
  `,
  // Helpdesk: 3 open requests per kid was too tight. Homes still on that old default go to 10 (0 now means no limit).
  `
  UPDATE homes SET helpdesk_max_open = 10 WHERE helpdesk_max_open = 3;
  `,
  // More schedules (every N days, monthly), a due time with fewer points when late, routines (ordered steps with a
  // timer), kids taking turns, and chores that approve themselves.
  `
  ALTER TABLE chores ADD COLUMN cadence TEXT CHECK (cadence IN ('interval', 'monthly'));
  ALTER TABLE chores ADD COLUMN every_days INTEGER;
  ALTER TABLE chores ADD COLUMN month_day INTEGER;
  ALTER TABLE chores ADD COLUMN due_time TEXT;
  ALTER TABLE chores ADD COLUMN late_points INTEGER;
  ALTER TABLE chores ADD COLUMN routine TEXT CHECK (routine IN ('morning', 'afterschool', 'bedtime'));
  ALTER TABLE chores ADD COLUMN routine_pos INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE chores ADD COLUMN minutes INTEGER;
  ALTER TABLE chores ADD COLUMN rotate TEXT CHECK (rotate IN ('daily', 'weekly'));
  ALTER TABLE chores ADD COLUMN auto_approve INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE chore_assignments ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE chore_instances ADD COLUMN due_time TEXT;
  ALTER TABLE chore_instances ADD COLUMN late_points INTEGER;
  ALTER TABLE chore_instances ADD COLUMN late INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE chore_instances ADD COLUMN routine TEXT;
  ALTER TABLE chore_instances ADD COLUMN routine_pos INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE chore_instances ADD COLUMN minutes INTEGER;
  ALTER TABLE chore_instances ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE members ADD COLUMN read_aloud TEXT NOT NULL DEFAULT 'auto' CHECK (read_aloud IN ('auto', 'on', 'off'));
  `,
  // Allowance and money jars: points turn into money split across Spend, Save and Give, a weekly allowance and
  // monthly interest on savings. Same rules as the points ledger: append-only, balances are sums.
  `
  ALTER TABLE homes ADD COLUMN money_enabled INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE homes ADD COLUMN money_symbol TEXT NOT NULL DEFAULT '$';
  ALTER TABLE homes ADD COLUMN cents_per_point INTEGER NOT NULL DEFAULT 10;
  ALTER TABLE homes ADD COLUMN jar_split TEXT NOT NULL DEFAULT '{"spend":70,"save":20,"give":10}';
  ALTER TABLE homes ADD COLUMN save_interest INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE members ADD COLUMN allowance_cents INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE members ADD COLUMN allowance_day INTEGER NOT NULL DEFAULT 6;
  ALTER TABLE members ADD COLUMN allowance_since TEXT;
  CREATE TABLE money_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    jar TEXT NOT NULL CHECK (jar IN ('spend', 'save', 'give')),
    cents INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('cashout', 'allowance', 'interest', 'withdraw', 'deposit', 'move')),
    reason TEXT NOT NULL,
    date TEXT NOT NULL,
    by_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX money_ledger_member ON money_ledger(member_id, jar);
  CREATE TRIGGER money_ledger_no_update BEFORE UPDATE ON money_ledger
  BEGIN SELECT RAISE(ABORT, 'money_ledger is append-only'); END;
  CREATE TRIGGER money_ledger_no_delete BEFORE DELETE ON money_ledger
  WHEN EXISTS (SELECT 1 FROM members WHERE id = OLD.member_id) AND EXISTS (SELECT 1 FROM homes WHERE id = OLD.home_id)
  BEGIN SELECT RAISE(ABORT, 'money_ledger is append-only'); END;
  -- Allowance and interest run once per kid per period, even if the server checks many times.
  CREATE TABLE money_runs (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    period TEXT NOT NULL,
    PRIMARY KEY (member_id, kind, period)
  );
  `,
  // Push notifications (Web Push) for parents' phones and the family tablet, and the weekly recap.
  `
  CREATE TABLE push_subscriptions (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    device_id TEXT,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_ok_at TEXT
  );
  CREATE INDEX push_subscriptions_home ON push_subscriptions(home_id);
  -- Things sent once (a due-soon nudge, a weekly recap), so a restart or a second check never repeats them.
  CREATE TABLE push_sent (
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (home_id, key)
  );
  ALTER TABLE homes ADD COLUMN recap_seen TEXT;
  `,
  // Sports: each kid's followed teams from the family's sports tracker. The tracker's address per home, and each
  // kid's private key from their tracker account (sealed like the other keys).
  `
  ALTER TABLE homes ADD COLUMN sports_url TEXT;
  ALTER TABLE members ADD COLUMN sports_key TEXT;
  `,
  // Weather: the family's Weather Scout server and an app key from it (sealed like the other keys).
  `
  ALTER TABLE homes ADD COLUMN weather_url TEXT;
  ALTER TABLE homes ADD COLUMN weather_key TEXT;
  `,
  // Dendrop link: a time-out can pause the kid's chat in Dendrop, the family chat app: the whole time, or until today's
  // chores are done.
  `
  ALTER TABLE timeouts ADD COLUMN chat TEXT CHECK (chat IN ('all', 'chores'));
  `,
  // Repeating Doctors appointments. The series holds the rule; each visit is a normal therapy_appointments row (so
  // prep questions, follow-up, status, calendars and summaries work per visit). Visits are made a few months ahead and
  // topped up as time passes; next_index is the next visit number to make, so a deleted visit never comes back.
  `
  CREATE TABLE appointment_series (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    provider TEXT,
    location TEXT,
    notes TEXT,
    duration_minutes INTEGER,
    start_date TEXT NOT NULL,
    time TEXT NOT NULL,
    repeat_every INTEGER NOT NULL CHECK (repeat_every BETWEEN 1 AND 365),
    repeat_unit TEXT NOT NULL CHECK (repeat_unit IN ('day', 'week', 'month')),
    end_date TEXT,
    end_count INTEGER,
    next_index INTEGER NOT NULL DEFAULT 0,
    finished INTEGER NOT NULL DEFAULT 0,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX appointment_series_home ON appointment_series(home_id, finished);
  ALTER TABLE therapy_appointments ADD COLUMN series_id TEXT REFERENCES appointment_series(id) ON DELETE SET NULL;
  ALTER TABLE therapy_appointments ADD COLUMN series_index INTEGER;
  CREATE INDEX therapy_appointments_series ON therapy_appointments(series_id, series_index);
  `,
  // Practice and habits: reading minutes, instrument practice, homework. A kid logs a practice (with a timer); it waits
  // for a grown-up unless the habit is trusted. One log per habit per day: practicing again adds minutes to it.
  `
  CREATE TABLE habits (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '🎯',
    minutes INTEGER,
    target_days INTEGER NOT NULL DEFAULT 5 CHECK (target_days BETWEEN 1 AND 7),
    points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
    needs_ok INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX habits_member ON habits(member_id, active);
  CREATE TABLE habit_logs (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    minutes INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'approved', 'rejected')),
    note TEXT,
    paid INTEGER NOT NULL DEFAULT 0,
    reviewed_at TEXT,
    reviewed_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (habit_id, date)
  );
  CREATE INDEX habit_logs_home ON habit_logs(home_id, status);
  `,
  // Feelings check-in: one per kid per day (tapping again changes it). Parents see them; a hard feeling can buzz them.
  `
  CREATE TABLE kid_feelings (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    feeling TEXT NOT NULL,
    reasons TEXT NOT NULL DEFAULT '[]',
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (member_id, date)
  );
  ALTER TABLE homes ADD COLUMN feelings_alert INTEGER NOT NULL DEFAULT 1;
  `,
  // Photo frame on the family wall: an Immich album (its address, album and a sealed API key) and/or this week's
  // photo-proof highlights. Settings are one JSON blob per home.
  `
  ALTER TABLE homes ADD COLUMN photo_frame TEXT;
  ALTER TABLE homes ADD COLUMN immich_key TEXT;
  `,
  // Family meetings: a guided weekly sit-down on the wall or a parent's screen. What was said is kept: each kid's
  // "this week I'll..." (shown on their board until the next meeting), cheers (with any points given) and plans.
  `
  CREATE TABLE family_meetings (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    held_on TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}',
    created_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX family_meetings_home ON family_meetings(home_id, held_on);
  `,
  // Chore trading: two kids swap today's chores, or one asks a sibling to help and they split the points. A swap
  // trades what the two instances are (title, points...), so nothing is re-created for the original kid; "traded"
  // keeps chore edits from undoing it. Parents can let trades happen freely, check each one, or turn trading off.
  `
  CREATE TABLE chore_trades (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('swap', 'help')),
    from_member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    to_member TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    instance_id TEXT NOT NULL REFERENCES chore_instances(id) ON DELETE CASCADE,
    other_instance_id TEXT REFERENCES chore_instances(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'offered' CHECK (status IN ('offered', 'accepted', 'done', 'declined', 'cancelled')),
    date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    decided_at TEXT
  );
  CREATE INDEX chore_trades_home ON chore_trades(home_id, status);
  ALTER TABLE chore_instances ADD COLUMN helper_id TEXT REFERENCES members(id) ON DELETE SET NULL;
  ALTER TABLE chore_instances ADD COLUMN traded INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE homes ADD COLUMN trade_mode TEXT NOT NULL DEFAULT 'ask';
  `,
  // Rocky's den: the furniture each kid bought for their den (with points), and whether it's out in the room.
  `
  CREATE TABLE den_items (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    placed INTEGER NOT NULL DEFAULT 1,
    bought_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (member_id, item_id)
  );
  `,
  // Shared family lists: groceries, packing, to-dos. Kids (and the wall tablet) can add to lists that allow it.
  `
  CREATE TABLE lists (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '📝',
    kids_can_add INTEGER NOT NULL DEFAULT 1,
    on_wall INTEGER NOT NULL DEFAULT 1,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX lists_home ON lists(home_id, position);
  CREATE TABLE list_items (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    note TEXT,
    done INTEGER NOT NULL DEFAULT 0,
    added_by_member_id TEXT REFERENCES members(id) ON DELETE SET NULL,
    added_by_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    done_at TEXT
  );
  CREATE INDEX list_items_list ON list_items(list_id, done, created_at);
  `,
  // Caregivers (grandparents, babysitters, a co-parent's partner): parents with day-to-day access only, joined with
  // their own code and optionally only until a date. And two homes: a repeating "at the other home" pattern per kid
  // plus one-off away dates, on which no chores are due here.
  `
  ALTER TABLE members ADD COLUMN access TEXT NOT NULL DEFAULT 'full';
  ALTER TABLE members ADD COLUMN access_until TEXT;
  ALTER TABLE homes ADD COLUMN caregiver_code TEXT;
  CREATE UNIQUE INDEX homes_caregiver_code ON homes(caregiver_code);
  ALTER TABLE members ADD COLUMN away_plan TEXT;
  CREATE TABLE kid_away (
    id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    label TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX kid_away_member ON kid_away(member_id, start_date);
  `,
  // Screen-time bank: minutes kids earn from chores (or swap points for), and the sessions they spend them on.
  // Its own ledger in minutes, append-only like points. Sessions tell Home Assistant when to switch things on and off.
  `
  CREATE TABLE screen_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    minutes INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('earn', 'swap', 'grant', 'use', 'refund', 'reversal')),
    reason TEXT NOT NULL,
    date TEXT NOT NULL,
    instance_id TEXT,
    session_id TEXT,
    by_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX screen_ledger_member ON screen_ledger(member_id, date);
  CREATE INDEX screen_ledger_instance ON screen_ledger(instance_id);
  CREATE TABLE screen_sessions (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    minutes INTEGER NOT NULL,
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    ends_at TEXT NOT NULL,
    ended_at TEXT,
    end_reason TEXT
  );
  CREATE INDEX screen_sessions_open ON screen_sessions(home_id, ended_at);
  ALTER TABLE homes ADD COLUMN screen_time TEXT;
  `,
  // Family events: the home's own calendar (practices, parties, school trips), typed in, snapped from a flyer with AI,
  // or pulled from a linked calendar. calendar_accounts are the linked Google / Microsoft / CalDAV calendars, and
  // event_links remember which remote event each family event is, for two-way sync.
  `
  CREATE TABLE family_events (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    date TEXT NOT NULL,
    end_date TEXT,
    time TEXT,
    end_time TEXT,
    location TEXT,
    notes TEXT,
    member_ids TEXT NOT NULL DEFAULT '[]',
    kids_see INTEGER NOT NULL DEFAULT 1,
    source TEXT NOT NULL DEFAULT 'manual',
    account_id TEXT,
    deleted INTEGER NOT NULL DEFAULT 0,
    created_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX family_events_home ON family_events(home_id, date);
  CREATE TABLE calendar_accounts (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('google', 'microsoft', 'caldav')),
    name TEXT NOT NULL,
    url TEXT,
    username TEXT,
    secret TEXT,
    calendar_id TEXT,
    calendar_name TEXT,
    pull INTEGER NOT NULL DEFAULT 1,
    push INTEGER NOT NULL DEFAULT 1,
    member_ids TEXT NOT NULL DEFAULT '[]',
    synced_at TEXT,
    error TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE event_links (
    event_id TEXT NOT NULL REFERENCES family_events(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES calendar_accounts(id) ON DELETE CASCADE,
    remote_id TEXT NOT NULL,
    etag TEXT,
    synced_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (event_id, account_id)
  );
  CREATE UNIQUE INDEX event_links_remote ON event_links(account_id, remote_id);
  `,
  // Languages: the home's language for kid screens and the family wall, and a kid's own (null = the home's).
  `
  ALTER TABLE homes ADD COLUMN language TEXT NOT NULL DEFAULT 'en';
  ALTER TABLE members ADD COLUMN language TEXT;
  `,
  // LootDen, both ways: what each kid played today (LootDen reports it), the games a reward can unlock, and rewards
  // that unlock one of them for a while.
  `
  CREATE TABLE gaming_reports (
    home_id TEXT PRIMARY KEY REFERENCES homes(id) ON DELETE CASCADE,
    games TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE gaming_play (
    member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    minutes INTEGER NOT NULL,
    playing TEXT,
    remaining INTEGER,
    updated_at TEXT NOT NULL
  );
  ALTER TABLE shop_items ADD COLUMN unlock_game TEXT;
  ALTER TABLE shop_items ADD COLUMN unlock_hours INTEGER;
  ALTER TABLE shop_orders ADD COLUMN unlock_game TEXT;
  ALTER TABLE shop_orders ADD COLUMN unlock_hours INTEGER;
  `,
  // Nighttime Ninja grocery requests: a list can send what kids add to Nighttime Ninja's Requests tab, where a parent
  // says yes (onto the shopping list they pick) or no. Each item remembers where its request stands.
  `
  ALTER TABLE homes ADD COLUMN ninja_url TEXT;
  ALTER TABLE homes ADD COLUMN ninja_home_id TEXT;
  ALTER TABLE homes ADD COLUMN ninja_token TEXT;
  ALTER TABLE lists ADD COLUMN ninja_requests INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE list_items ADD COLUMN request_status TEXT;
  ALTER TABLE list_items ADD COLUMN request_list TEXT;
  `,
  // The Ask page: Judge Trash Panda's rulings on kids' arguments, and the open chats with Dr. Bandit and Coach Ringtail.
  `
  CREATE TABLE ai_rulings (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX ai_rulings_home ON ai_rulings(home_id, created_at);
  CREATE TABLE ai_chats (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    urgent INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX ai_chats_home ON ai_chats(home_id, kind, created_at);
  `,
  // Two homes becomes a switch in Settings, off by default. Homes that already set a kid's pattern or away dates keep it on.
  `
  ALTER TABLE homes ADD COLUMN two_homes INTEGER NOT NULL DEFAULT 0;
  UPDATE homes SET two_homes = 1 WHERE id IN (SELECT m.home_id FROM members m WHERE m.role = 'kid'
    AND (m.away_plan IS NOT NULL OR EXISTS (SELECT 1 FROM kid_away a WHERE a.member_id = m.id)));
  `,
  // Helpdesk "Buy something" asks go to Nighttime Ninja's Requests tab too, when it's linked. Asks already waiting in a
  // linked home go over on the next sync.
  `
  ALTER TABLE helpdesk_requests ADD COLUMN ninja_status TEXT;
  UPDATE helpdesk_requests SET ninja_status = 'sending' WHERE kind = 'buy' AND text IS NOT NULL AND status = 'waiting' AND closed_at IS NULL
    AND home_id IN (SELECT id FROM homes WHERE ninja_home_id IS NOT NULL AND ninja_token IS NOT NULL);
  `,
  // Read-aloud with Kokoro: the address of the family's Kokoro speech server (e.g. Kokoro-FastAPI), an optional key,
  // and the voice to read with. No address means the device's own voice, as before.
  `
  ALTER TABLE homes ADD COLUMN tts_url TEXT;
  ALTER TABLE homes ADD COLUMN tts_key TEXT;
  ALTER TABLE homes ADD COLUMN tts_voice TEXT;
  `,
  // Wishes, the family's wishlist app: a Helpdesk "Add to my wishlist" ask goes onto the kid's Wishes list.
  `
  ALTER TABLE homes ADD COLUMN wishes_url TEXT;
  ALTER TABLE homes ADD COLUMN wishes_token TEXT;
  ALTER TABLE members ADD COLUMN wishes_profile_id INTEGER;
  ALTER TABLE helpdesk_requests ADD COLUMN wishes_status TEXT;
  ALTER TABLE helpdesk_requests ADD COLUMN wishes_link TEXT;
  ALTER TABLE helpdesk_requests ADD COLUMN wishes_error TEXT;
  `,
  // BookBandit, the family's book library: it reports each kid's reading minutes into their Reading practice and the
  // books they finish. external_minutes is BookBandit's running total for that day, kept apart from the kid's own taps
  // so a repeated report only adds the difference. A finished book pays the home's book bonus once per book.
  `
  ALTER TABLE habit_logs ADD COLUMN external_minutes INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE homes ADD COLUMN book_bonus INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE homes ADD COLUMN book_bonus_needs_ok INTEGER NOT NULL DEFAULT 1;
  CREATE TABLE finished_books (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    book_id TEXT NOT NULL,
    title TEXT,
    date TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'approved', 'rejected')),
    reviewed_at TEXT,
    reviewed_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (member_id, book_id)
  );
  CREATE INDEX finished_books_home ON finished_books(home_id, status);
  `,
  // An admin can say "the next TinyAuth (OIDC) sign-in with this email or username is this account".
  `
  ALTER TABLE users ADD COLUMN oidc_link_hint TEXT COLLATE NOCASE;
  `,
  // School work: homework, tests and projects with a due date, per kid. A kid ticks it off (waiting for a grown-up when
  // it pays points); a test collects the days the kid studied and, afterwards, a score. event_id is the family calendar
  // event it was made from ("Science SOL"), which the calendar then hides so it doesn't show twice.
  `
  CREATE TABLE school_work (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('homework', 'test', 'project')),
    title TEXT NOT NULL,
    subject TEXT,
    due_date TEXT NOT NULL,
    notes TEXT,
    steps TEXT NOT NULL DEFAULT '[]',
    studied TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'waiting', 'done')),
    points INTEGER NOT NULL DEFAULT 0,
    paid INTEGER NOT NULL DEFAULT 0,
    score TEXT,
    event_id TEXT,
    done_at TEXT,
    done_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX school_work_kid ON school_work(member_id, due_date);
  CREATE INDEX school_work_home ON school_work(home_id, due_date);
  -- Math facts helper: a parent's plan per kid (tables, × and ÷, cards a day, points), each fact's spaced-review box,
  -- and a log of what the kid did (recall answers, facts explored, which way helped).
  ALTER TABLE members ADD COLUMN math_plan TEXT;
  ALTER TABLE members ADD COLUMN math_paid_on TEXT;
  CREATE TABLE math_facts (
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    fact TEXT NOT NULL,
    box INTEGER NOT NULL DEFAULT 0,
    due TEXT NOT NULL,
    right_count INTEGER NOT NULL DEFAULT 0,
    wrong_count INTEGER NOT NULL DEFAULT 0,
    hint_count INTEGER NOT NULL DEFAULT 0,
    last_seen TEXT,
    PRIMARY KEY (member_id, fact)
  );
  CREATE TABLE math_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    fact TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('recall', 'explore')),
    result TEXT NOT NULL,
    way TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX math_log_kid ON math_log(member_id, date);
  `,
  // Holiday mode (countdown, elf of the day, nice meter, sleigh tracker, North Pole cams): the home's settings as JSON
  // (NULL = never set up, which is off), and each kid's elf task per day. An elf task that pays points waits for a
  // grown-up unless the home says not to; points go through the ledger like any bonus.
  `
  ALTER TABLE homes ADD COLUMN holiday TEXT;
  CREATE TABLE elf_tasks (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    task TEXT NOT NULL,
    elf TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'done', 'rejected')),
    paid INTEGER NOT NULL DEFAULT 0,
    note TEXT,
    reviewed_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (member_id, date)
  );
  CREATE INDEX elf_tasks_home ON elf_tasks(home_id, status);
  `,
  // Naughty points: a grown-up takes a few points off a kid's nice meter, with a reason. They live here and never in
  // the points ledger, so a kid's balance, allowance, stats and charts don't change.
  `
  CREATE TABLE naughty_marks (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    points INTEGER NOT NULL CHECK (points BETWEEN 1 AND 25),
    reason TEXT,
    given_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX naughty_marks_kid ON naughty_marks(member_id, date);
  `,
  // Nice points: the mirror of naughty points. They share the naughty_marks table, with kind telling them apart, and
  // just like naughty points they only move the nice meter, never the points ledger.
  `
  ALTER TABLE naughty_marks ADD COLUMN kind TEXT NOT NULL DEFAULT 'naughty' CHECK (kind IN ('naughty', 'nice'));
  `,
  // New words (Doctors → Speech): words a kid is learning to say, and each time a grown-up heard one. Milestones
  // ("say it 10 times: 5 points") are the kid's (members.word_milestones, NULL = the defaults) unless a word has its own.
  // Points go through the ledger like any bonus; each tap remembers what it paid so undoing it takes that back.
  `
  ALTER TABLE members ADD COLUMN word_milestones TEXT;
  ALTER TABLE share_links ADD COLUMN show_words INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE speech_words (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    word TEXT NOT NULL,
    note TEXT,
    milestones TEXT,
    added_on TEXT NOT NULL,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE UNIQUE INDEX speech_words_kid_word ON speech_words(member_id, lower(word));
  CREATE TABLE speech_word_says (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    word_id TEXT NOT NULL REFERENCES speech_words(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    awarded INTEGER NOT NULL DEFAULT 0,
    by_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX speech_word_says_word ON speech_word_says(word_id, created_at);
  CREATE INDEX speech_word_says_kid ON speech_word_says(member_id, date);
  `,
  // Learning time: each kid's grade (null = by age; it moves up each July from the school year it was set in), the plan
  // (questions a day, points, subjects off) and a log of every answer, by skill, for the parent's stats.
  `
  ALTER TABLE members ADD COLUMN grade TEXT;
  ALTER TABLE members ADD COLUMN grade_year INTEGER;
  ALTER TABLE members ADD COLUMN learn_plan TEXT;
  ALTER TABLE members ADD COLUMN learn_paid_on TEXT;
  CREATE TABLE learn_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    card INTEGER NOT NULL,
    level TEXT NOT NULL,
    skill TEXT NOT NULL,
    result TEXT NOT NULL CHECK (result IN ('right', 'second', 'wrong')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (member_id, date, card)
  );
  CREATE INDEX learn_log_kid ON learn_log(member_id, date);
  `,
  // The family drawing board: pictures drawn on the family wall, kept as files in the data folder (doodles/<home>/).
  `
  CREATE TABLE doodles (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    member_id TEXT REFERENCES members(id) ON DELETE SET NULL,
    file TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX doodles_home ON doodles(home_id, created_at);
  `,
  // The home map: a drawing of the house, floor by floor, with rooms tied to Home Assistant lights and motion sensors.
  // A floor can have a picture (a floor-plan photo or sketch, kept in the data folder under housemap/<home>/); rooms
  // are shapes on a 1000-wide canvas. Home Assistant's address and a long-lived token are saved per home (sealed).
  `
  ALTER TABLE homes ADD COLUMN hass_url TEXT;
  ALTER TABLE homes ADD COLUMN hass_token TEXT;
  ALTER TABLE homes ADD COLUMN house_map TEXT;
  CREATE TABLE house_floors (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    image TEXT,
    aspect REAL NOT NULL DEFAULT 0.7,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX house_floors_home ON house_floors(home_id, position);
  CREATE TABLE house_rooms (
    id TEXT PRIMARY KEY,
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    floor_id TEXT NOT NULL REFERENCES house_floors(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'room',
    shape TEXT NOT NULL,
    things TEXT NOT NULL DEFAULT '[]',
    lights TEXT NOT NULL DEFAULT '[]',
    motion TEXT NOT NULL DEFAULT '[]',
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX house_rooms_floor ON house_rooms(floor_id, position);
  `,
  // Santa TV: the sleigh tracker as a live TV channel (settings, clips and the channel's secret link).
  `
  ALTER TABLE homes ADD COLUMN santa_tv TEXT;
  `,
  // Repeating reminders count months and years from the series' first date, so the 31st doesn't slide to the 28th.
  // Existing ones start counting from their current date.
  `
  ALTER TABLE reminders ADD COLUMN repeat_anchor TEXT;
  UPDATE reminders SET repeat_anchor = due_date WHERE repeat_unit IS NOT NULL;
  `,
  // Idempotency keys for /api/v1 writes: a retried request gets the first answer back instead of doing it twice.
  `
  CREATE TABLE api_idempotency (
    home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    request TEXT NOT NULL,
    status INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (home_id, key)
  );
  `,
];

export function openDb(dataDir: string): DatabaseSync {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'den-duty.db');
  // The app used to be called Daytime Ninja: carry an existing database over under the new name.
  const old = path.join(dataDir, 'daytime-ninja.db');
  if (!fs.existsSync(file) && fs.existsSync(old)) {
    for (const ext of ['', '-wal', '-shm']) if (fs.existsSync(old + ext)) fs.renameSync(old + ext, file + ext);
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

export function openMemoryDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync): void {
  const version = Number((db.prepare('PRAGMA user_version').get() as Row).user_version);
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[i]);
      db.exec(`PRAGMA user_version = ${i + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

/** Runs fn inside a transaction. Inside another one it just joins it (the outer one commits or rolls back). */
export function tx<T>(db: DatabaseSync, fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
