-- Rename tiers to the standard rarity ladder (and new climb distances, which
-- live in code). RENAME VALUE keeps every stored answer and guess intact.
ALTER TYPE tier RENAME VALUE 'gaggle' TO 'common';
ALTER TYPE tier RENAME VALUE 'waddle' TO 'uncommon';
ALTER TYPE tier RENAME VALUE 'honk' TO 'rare';
ALTER TYPE tier RENAME VALUE 'wingspan' TO 'epic';
ALTER TYPE tier RENAME VALUE 'golden' TO 'legendary';

-- Leaderboards read display names and per-day totals.
ALTER TABLE players ADD COLUMN IF NOT EXISTS name_updated_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS guesses_daily_player ON guesses (player_id) WHERE mode = 'daily';
