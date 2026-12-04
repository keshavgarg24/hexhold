/** Applied in order and recorded; never edit one that has shipped, add another. */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE accounts (
    id             TEXT    PRIMARY KEY,
    game_id        TEXT    NOT NULL UNIQUE,
    name           TEXT    NOT NULL,
    name_key       TEXT    NOT NULL UNIQUE,
    color          TEXT    NOT NULL,
    recovery_hash  TEXT    NOT NULL,
    token_version  INTEGER NOT NULL DEFAULT 1,
    profile        JSONB   NOT NULL,
    tour_done      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     BIGINT  NOT NULL,
    avatar         JSONB   NOT NULL,
    -- One look, one owner.
    avatar_key     TEXT    NOT NULL UNIQUE,
    emotes         JSONB   NOT NULL DEFAULT '[]',
    daily_goal     INTEGER NOT NULL DEFAULT 50,
    utc_offset     INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX accounts_name_prefix ON accounts (name_key text_pattern_ops);

  CREATE TABLE rooms (
    id           TEXT    PRIMARY KEY,
    code         TEXT    UNIQUE,
    name         TEXT    NOT NULL,
    description  TEXT    NOT NULL DEFAULT '',
    listed       BOOLEAN NOT NULL DEFAULT FALSE,
    owner_id     TEXT    REFERENCES accounts(id) ON DELETE CASCADE,
    map          JSONB   NOT NULL,
    rules        JSONB   NOT NULL,
    created_at   BIGINT  NOT NULL
  );
  CREATE INDEX rooms_owner ON rooms (owner_id);
  CREATE INDEX rooms_listed ON rooms (created_at DESC) WHERE listed;

  CREATE TABLE banners (
    id       TEXT PRIMARY KEY,
    room_id  TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    name     TEXT NOT NULL,
    code     TEXT NOT NULL UNIQUE
  );

  CREATE TABLE players (
    room_id            TEXT    NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    id                 TEXT    NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    supplies           INTEGER NOT NULL DEFAULT 0 CHECK (supplies >= 0),
    banner_id          TEXT    REFERENCES banners(id) ON DELETE SET NULL,
    capital            TEXT,
    energy             INTEGER NOT NULL CHECK (energy >= 0),
    energy_at          BIGINT  NOT NULL,
    xp                 INTEGER NOT NULL DEFAULT 0,
    shield_until       BIGINT  NOT NULL DEFAULT 0,
    banner_changed_at  BIGINT  NOT NULL DEFAULT 0,
    last_seen          BIGINT  NOT NULL,
    stats              JSONB   NOT NULL,
    discoveries        JSONB   NOT NULL DEFAULT '{}',
    losses             JSONB   NOT NULL DEFAULT '{}',
    withered           INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (room_id, id)
  );
  CREATE INDEX players_account ON players (id);

  CREATE TABLE cells (
    room_id   TEXT     NOT NULL,
    cell      TEXT     NOT NULL,
    owner_id  TEXT     NOT NULL,
    wall      SMALLINT NOT NULL DEFAULT 0 CHECK (wall >= 0),
    depot     BOOLEAN  NOT NULL DEFAULT FALSE,
    supply    SMALLINT NOT NULL DEFAULT 3,
    cut_at    BIGINT,
    PRIMARY KEY (room_id, cell),
    FOREIGN KEY (room_id, owner_id) REFERENCES players(room_id, id) ON DELETE CASCADE
  );
  CREATE INDEX cells_owner ON cells (room_id, owner_id);

  CREATE TABLE season (
    room_id     TEXT    PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
    number      INTEGER NOT NULL,
    started_at  BIGINT  NOT NULL,
    ends_at     BIGINT  NOT NULL
  );

  CREATE TABLE season_results (
    room_id   TEXT    NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    season    INTEGER NOT NULL,
    ended_at  BIGINT  NOT NULL,
    winners   JSONB   NOT NULL,
    PRIMARY KEY (room_id, season)
  );

  CREATE TABLE shouts (
    id         TEXT   PRIMARY KEY,
    room_id    TEXT   NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    player_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    channel    TEXT   NOT NULL,
    banner_id  TEXT,
    cell       TEXT,
    body       TEXT   NOT NULL,
    emote      JSONB,
    at         BIGINT NOT NULL
  );
  CREATE INDEX shouts_recent ON shouts (room_id, at DESC);

  CREATE TABLE tasks (
    id             TEXT    PRIMARY KEY,
    account_id     TEXT    NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    title          TEXT    NOT NULL,
    created_at     BIGINT  NOT NULL,
    done_at        BIGINT,
    focus_minutes  INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX tasks_account ON tasks (account_id, done_at, created_at);

  CREATE TABLE focus_sessions (
    id           TEXT    PRIMARY KEY,
    account_id   TEXT    NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    room_id      TEXT    NOT NULL,
    task_id      TEXT    REFERENCES tasks(id) ON DELETE SET NULL,
    goal         TEXT    NOT NULL,
    share_goal   BOOLEAN NOT NULL,
    minutes      INTEGER NOT NULL,
    started_at   BIGINT  NOT NULL,
    ends_at      BIGINT  NOT NULL,
    finished_at  BIGINT,
    status       TEXT    NOT NULL,
    reached      TEXT,
    focused      INTEGER NOT NULL DEFAULT 0,
    supplies     INTEGER NOT NULL DEFAULT 0,
    xp           INTEGER NOT NULL DEFAULT 0
  );
  CREATE UNIQUE INDEX focus_one_running ON focus_sessions (account_id) WHERE status = 'running';
  CREATE INDEX focus_history ON focus_sessions (account_id, started_at DESC);
  CREATE INDEX focus_recent ON focus_sessions (finished_at) WHERE focused > 0;

  CREATE TABLE follows (
    follower_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    followee_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    at           BIGINT NOT NULL,
    PRIMARY KEY (follower_id, followee_id),
    CHECK (follower_id <> followee_id)
  );
  CREATE INDEX follows_followee ON follows (followee_id);

  CREATE TABLE blocks (
    blocker_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    blocked_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    PRIMARY KEY (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
  );

  CREATE TABLE posts (
    id         TEXT   PRIMARY KEY,
    author_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    body       TEXT   NOT NULL,
    at         BIGINT NOT NULL
  );
  CREATE INDEX posts_author ON posts (author_id, at DESC);

  CREATE TABLE messages (
    id            BIGSERIAL PRIMARY KEY,
    sender_id     TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    recipient_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    body          TEXT   NOT NULL,
    at            BIGINT NOT NULL,
    read_at       BIGINT
  );
  CREATE INDEX messages_pair ON messages (LEAST(sender_id, recipient_id), GREATEST(sender_id, recipient_id), id DESC);
  CREATE INDEX messages_unread ON messages (recipient_id) WHERE read_at IS NULL;

  CREATE TABLE reports (
    id           BIGSERIAL PRIMARY KEY,
    reporter_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    target_id    TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    reason       TEXT   NOT NULL,
    detail       TEXT   NOT NULL,
    at           BIGINT NOT NULL
  )
  `,
  `
  ALTER TABLE players ADD COLUMN resettled_at BIGINT NOT NULL DEFAULT 0;
  ALTER TABLE rooms ADD COLUMN purpose TEXT NOT NULL DEFAULT 'friends';

  CREATE TABLE sprints (
    id          TEXT    PRIMARY KEY,
    room_id     TEXT    NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    host_id     TEXT    NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    title       TEXT    NOT NULL,
    minutes     INTEGER NOT NULL,
    started_at  BIGINT  NOT NULL,
    ends_at     BIGINT  NOT NULL
  );
  CREATE INDEX sprints_room ON sprints (room_id, started_at DESC);

  ALTER TABLE focus_sessions ADD COLUMN sprint_id TEXT REFERENCES sprints(id) ON DELETE SET NULL;
  CREATE INDEX focus_sprint ON focus_sessions (sprint_id) WHERE sprint_id IS NOT NULL
  `,
  `
  -- The finer grid: land from the old one cannot be carried over, so territory starts again.
  DELETE FROM cells;
  UPDATE players SET capital = NULL, resettled_at = 0;
  UPDATE rooms SET map = jsonb_set(map, '{edits}', '[]');

  ALTER TABLE rooms ADD COLUMN visibility    TEXT    NOT NULL DEFAULT 'private';
  UPDATE rooms SET visibility = 'public' WHERE listed;
  DROP INDEX rooms_listed;
  ALTER TABLE rooms DROP COLUMN listed;
  CREATE INDEX rooms_open ON rooms (created_at DESC) WHERE visibility <> 'private';
  ALTER TABLE rooms ADD COLUMN archived      BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE rooms ADD COLUMN announcement  TEXT    NOT NULL DEFAULT '';
  ALTER TABLE rooms ADD COLUMN chat_locked   BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE rooms ADD COLUMN slow_seconds  INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE rooms ADD COLUMN links_allowed BOOLEAN NOT NULL DEFAULT TRUE;
  ALTER TABLE rooms ADD COLUMN blocked_words JSONB   NOT NULL DEFAULT '[]';
  ALTER TABLE rooms ADD COLUMN verification  TEXT    NOT NULL DEFAULT 'checked';

  CREATE TABLE room_moderators (
    room_id     TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    account_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    PRIMARY KEY (room_id, account_id)
  );
  CREATE TABLE room_bans (
    room_id     TEXT   NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    account_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    reason      TEXT   NOT NULL DEFAULT '',
    at          BIGINT NOT NULL,
    PRIMARY KEY (room_id, account_id)
  );
  CREATE TABLE room_mutes (
    room_id     TEXT   NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    account_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    until       BIGINT NOT NULL,
    PRIMARY KEY (room_id, account_id)
  );
  CREATE TABLE room_requests (
    room_id     TEXT   NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    account_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    note        TEXT   NOT NULL DEFAULT '',
    at          BIGINT NOT NULL,
    PRIMARY KEY (room_id, account_id)
  );
  CREATE TABLE room_audit (
    id         BIGSERIAL PRIMARY KEY,
    room_id    TEXT   NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    actor_id   TEXT   REFERENCES accounts(id) ON DELETE SET NULL,
    action     TEXT   NOT NULL,
    detail     TEXT   NOT NULL DEFAULT '',
    at         BIGINT NOT NULL
  );
  CREATE INDEX room_audit_recent ON room_audit (room_id, id DESC);
  CREATE TABLE room_schedules (
    id            TEXT     PRIMARY KEY,
    room_id       TEXT     NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    created_by    TEXT     NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    title         TEXT     NOT NULL,
    minutes       INTEGER  NOT NULL,
    -- Bit 0 is Sunday. Times are in UTC.
    weekdays      SMALLINT NOT NULL,
    minute_of_day SMALLINT NOT NULL,
    last_run_day  TEXT     NOT NULL DEFAULT ''
  );

  CREATE TABLE chat_messages (
    id          BIGSERIAL PRIMARY KEY,
    channel     TEXT    NOT NULL,
    author_id   TEXT    NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    body        TEXT    NOT NULL,
    reply_to    BIGINT  REFERENCES chat_messages(id) ON DELETE SET NULL,
    at          BIGINT  NOT NULL,
    edited_at   BIGINT,
    removed     BOOLEAN NOT NULL DEFAULT FALSE,
    pinned_at   BIGINT
  );
  CREATE INDEX chat_channel ON chat_messages (channel, id DESC);
  CREATE INDEX chat_pinned ON chat_messages (channel) WHERE pinned_at IS NOT NULL;
  CREATE TABLE chat_reactions (
    message_id  BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    account_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    reaction    TEXT   NOT NULL,
    PRIMARY KEY (message_id, account_id, reaction)
  );
  CREATE TABLE chat_reads (
    account_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    channel     TEXT   NOT NULL,
    last_id     BIGINT NOT NULL,
    PRIMARY KEY (account_id, channel)
  );
  CREATE TABLE chat_reports (
    message_id   BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    reporter_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    reason       TEXT   NOT NULL,
    at           BIGINT NOT NULL,
    PRIMARY KEY (message_id, reporter_id)
  );

  -- Presence checks: when each was due is known only to the server until it is asked.
  ALTER TABLE focus_sessions ADD COLUMN checks       JSONB    NOT NULL DEFAULT '[]';
  ALTER TABLE focus_sessions ADD COLUMN verified     INTEGER  NOT NULL DEFAULT 0;
  ALTER TABLE focus_sessions ADD COLUMN level        TEXT     NOT NULL DEFAULT 'self';
  ALTER TABLE focus_sessions ADD COLUMN proof_note   TEXT     NOT NULL DEFAULT '';
  ALTER TABLE focus_sessions ADD COLUMN proof_link   TEXT     NOT NULL DEFAULT '';
  ALTER TABLE focus_sessions ADD COLUMN flags        JSONB    NOT NULL DEFAULT '[]';
  ALTER TABLE focus_sessions ADD COLUMN rating       SMALLINT;
  ALTER TABLE focus_sessions ADD COLUMN distractions INTEGER  NOT NULL DEFAULT 0;
  CREATE TABLE focus_reviews (
    session_id   TEXT   NOT NULL REFERENCES focus_sessions(id) ON DELETE CASCADE,
    reviewer_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    verdict      TEXT   NOT NULL,
    note         TEXT   NOT NULL DEFAULT '',
    at           BIGINT NOT NULL,
    PRIMARY KEY (session_id, reviewer_id)
  );
  ALTER TABLE accounts ADD COLUMN weekly_goal INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE buddies (
    -- One row per direction of asking; a pair is accepted once the other side agrees.
    from_id   TEXT    NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    to_id     TEXT    NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    accepted  BOOLEAN NOT NULL DEFAULT FALSE,
    at        BIGINT  NOT NULL,
    PRIMARY KEY (from_id, to_id),
    CHECK (from_id <> to_id)
  );
  CREATE INDEX buddies_to ON buddies (to_id);
  ALTER TABLE tasks ADD COLUMN estimate    INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE tasks ADD COLUMN planned_day TEXT    NOT NULL DEFAULT ''
  `,
  `
  ALTER TABLE accounts ADD COLUMN terms_version    TEXT NOT NULL DEFAULT '';
  ALTER TABLE accounts ADD COLUMN terms_agreed_at  TIMESTAMPTZ;
  ALTER TABLE accounts ADD COLUMN suspended_at     TIMESTAMPTZ;
  ALTER TABLE accounts ADD COLUMN suspended_reason TEXT NOT NULL DEFAULT '';

  -- Written by people who could not get in, or who need the operator for something.
  CREATE TABLE support_requests (
    id          BIGSERIAL   PRIMARY KEY,
    reason      TEXT        NOT NULL CHECK (reason IN ('server_full', 'problem', 'abuse', 'privacy')),
    email       TEXT        NOT NULL,
    message     TEXT        NOT NULL DEFAULT '',
    account_id  TEXT        REFERENCES accounts(id) ON DELETE SET NULL,
    context     JSONB       NOT NULL DEFAULT '{}',
    -- A keyed fingerprint of the sender's address, for limits. The address itself is never stored.
    source      TEXT        NOT NULL,
    status      TEXT        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at   TIMESTAMPTZ
  );
  CREATE INDEX support_open ON support_requests (created_at DESC) WHERE status = 'open';
  CREATE INDEX support_by_email ON support_requests (email, created_at DESC);
  CREATE INDEX support_by_source ON support_requests (source, created_at DESC)
  `,
  `
  -- Phones that may be sent notifications, such as a presence check while the app is closed.
  CREATE TABLE push_devices (
    token       TEXT        PRIMARY KEY,
    account_id  TEXT        NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    platform    TEXT        NOT NULL CHECK (platform IN ('ios', 'android')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen   TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX push_by_account ON push_devices (account_id, last_seen DESC)
  `,
  `
  CREATE INDEX messages_sender ON messages (sender_id, id DESC);
  CREATE INDEX messages_recipient ON messages (recipient_id, id DESC);
  CREATE INDEX chat_author ON chat_messages (author_id)
  `,
  `
  -- The link a room is listening to. No audio ever passes through the server.
  ALTER TABLE rooms ADD COLUMN music JSONB;
  ALTER TABLE rooms ADD COLUMN music_open BOOLEAN NOT NULL DEFAULT FALSE;

  -- Reminders sent on the server's own initiative, so nobody is sent too many.
  ALTER TABLE accounts ADD COLUMN nudges BOOLEAN NOT NULL DEFAULT TRUE;
  CREATE TABLE nudges (
    account_id  TEXT   NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    kind        TEXT   NOT NULL,
    at          BIGINT NOT NULL
  );
  CREATE INDEX nudges_recent ON nudges (account_id, at DESC)
  `,
];
