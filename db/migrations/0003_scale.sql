-- Built for many players at once. Leaderboards and stats read small running
-- totals instead of scanning every guess, rounds are timed by the server,
-- and a goose can move to another device with a one-time code.

-- One row per player per day, updated in the same transaction as each locked-in answer.
-- Replaces the daily_scores view from 0001, which summed every guess on each read.
DROP VIEW IF EXISTS daily_scores;
CREATE TABLE IF NOT EXISTS daily_scores (
  day        DATE NOT NULL,
  player_id  UUID NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  score      INT NOT NULL DEFAULT 0 CHECK (score >= 0),
  answered   INT NOT NULL DEFAULT 0 CHECK (answered >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (day, player_id)
);
-- Top N and "how many scored more than me" are index range scans.
CREATE INDEX IF NOT EXISTS daily_scores_board ON daily_scores (day, answered, score DESC);

-- All-time totals, one row per player.
CREATE TABLE IF NOT EXISTS player_totals (
  player_id  UUID PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
  total      BIGINT NOT NULL DEFAULT 0 CHECK (total >= 0),
  days       INT NOT NULL DEFAULT 0 CHECK (days >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS player_totals_board ON player_totals (total DESC);

-- When each player first opened each prompt. The server's clock decides when time is up.
CREATE TABLE IF NOT EXISTS round_starts (
  player_id  UUID NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  day        DATE NOT NULL,
  prompt_id  TEXT NOT NULL REFERENCES prompts (id),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, day, prompt_id)
);

-- Share of players naming each answer today ("12% of geese said this").
CREATE INDEX IF NOT EXISTS guesses_daily_prompt ON guesses (day, prompt_id) WHERE mode = 'daily';

-- Goose codes: a hash of the player's current transfer code, never the code itself.
ALTER TABLE players ADD COLUMN IF NOT EXISTS claim_hash TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS players_claim_hash ON players (claim_hash) WHERE claim_hash IS NOT NULL;

-- Names are unique, ignoring case, so nobody can pose as someone on the leaderboard.
-- The oldest account keeps the name; newer duplicates get a short suffix from their id.
UPDATE players p
SET display_name = left(p.display_name, 15) || ' ' || left(p.id::text, 4)
WHERE p.display_name IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM players q
    WHERE lower(q.display_name) = lower(p.display_name)
      AND (q.created_at, q.id) < (p.created_at, p.id)
  );
CREATE UNIQUE INDEX IF NOT EXISTS players_name_unique
  ON players (lower(display_name)) WHERE display_name IS NOT NULL;

-- Backfill the running totals from the guesses already recorded.
INSERT INTO daily_scores (day, player_id, score, answered)
SELECT day, player_id, sum(points)::int, count(*)::int
FROM guesses
WHERE mode = 'daily' AND player_id IS NOT NULL
GROUP BY day, player_id
ON CONFLICT (day, player_id) DO NOTHING;

INSERT INTO player_totals (player_id, total, days)
SELECT player_id, sum(score), count(*)::int
FROM daily_scores
GROUP BY player_id
ON CONFLICT (player_id) DO NOTHING;
