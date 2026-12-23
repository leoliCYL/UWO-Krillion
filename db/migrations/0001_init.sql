-- Dark Horse schema. Applied by `npm run db:migrate`.
-- Works on Neon (serverless Postgres) and any Postgres 14+.

CREATE TYPE tier AS ENUM ('herd', 'trotter', 'canter', 'galloper', 'darkhorse');

-- Prompts and their accepted answers. Source of truth is pipeline/content;
-- `npm run db:seed` upserts them here.
CREATE TABLE prompts (
  id           TEXT PRIMARY KEY,
  prompt       TEXT NOT NULL,
  category     TEXT NOT NULL,
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  content_hash TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE answers (
  prompt_id  TEXT NOT NULL REFERENCES prompts (id) ON DELETE CASCADE,
  id         TEXT NOT NULL,
  display    TEXT NOT NULL,
  aliases    TEXT[] NOT NULL DEFAULT '{}',
  prior_tier tier NOT NULL,              -- tier from the content pipeline
  tier       tier NOT NULL,              -- live tier: prior, or recalibrated from play data
  locked     BOOLEAN NOT NULL DEFAULT FALSE,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (prompt_id, id)
);

-- Optional curated schedule. Days without a row use the automatic rotation.
CREATE TABLE daily_sets (
  day        DATE PRIMARY KEY,
  prompt_ids TEXT[] NOT NULL CHECK (cardinality(prompt_ids) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Guests get a random id in a cookie. firebase_uid links an account later.
CREATE TABLE players (
  id           UUID PRIMARY KEY,
  firebase_uid TEXT UNIQUE,
  display_name TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One final result per player per prompt: the answer they locked in, or a
-- timeout (answer_id NULL). Feeds scores, stats and tier recalibration.
CREATE TABLE guesses (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  player_id  UUID REFERENCES players (id) ON DELETE SET NULL,
  mode       TEXT NOT NULL CHECK (mode IN ('daily', 'stampede')),
  day        DATE,                       -- set for daily guesses
  prompt_id  TEXT NOT NULL REFERENCES prompts (id),
  raw_input  TEXT NOT NULL CHECK (char_length(raw_input) <= 200),
  answer_id  TEXT,                       -- NULL means a miss
  tier       tier,
  points     INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (prompt_id, answer_id) REFERENCES answers (prompt_id, id),
  CHECK ((answer_id IS NULL) = (tier IS NULL)),
  CHECK (mode <> 'daily' OR day IS NOT NULL)
);

-- One daily result per player per prompt: replaying the same prompt is refused.
CREATE UNIQUE INDEX guesses_one_daily_answer
  ON guesses (player_id, day, prompt_id)
  WHERE mode = 'daily' AND player_id IS NOT NULL;

CREATE INDEX guesses_prompt_answer ON guesses (prompt_id, answer_id);
CREATE INDEX guesses_day_player ON guesses (day, player_id) WHERE mode = 'daily';

-- Daily totals per player, for leaderboards.
CREATE VIEW daily_scores AS
SELECT day, player_id, sum(points)::int AS score, count(*)::int AS answered
FROM guesses
WHERE mode = 'daily' AND player_id IS NOT NULL
GROUP BY day, player_id;

-- Wrong guesses, aggregated. The most common ones usually point at a missing
-- answer or alias; review them when curating content.
CREATE TABLE missed_inputs (
  prompt_id  TEXT NOT NULL REFERENCES prompts (id) ON DELETE CASCADE,
  normalized TEXT NOT NULL CHECK (char_length(normalized) <= 200),
  attempts   INTEGER NOT NULL DEFAULT 1,
  last_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (prompt_id, normalized)
);
