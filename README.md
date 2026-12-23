# Goose Climb: Western trivia

A rarity trivia game about Western University. Your goose, in a Western-purple t-shirt,
climbs University College tower and then flies up over London, Ontario. Each prompt, like
_"Name a building on Western's main campus"_, has many correct answers. The fewer players who
would think of yours, the higher you climb: a **Common** answer moves you 10 m, a
**Legendary** one (one in a Westernillion) flies you 100 m. Every prompt has exactly one
Legendary answer; the rest are graded Common to Epic by how popular they are.

| Tier      | Climb | Share of players |
| --------- | ----: | ---------------- |
| Common    |  10 m | ≥ 15%            |
| Uncommon  |  25 m | 6–15%            |
| Rare      |  50 m | 2–6%             |
| Epic      |  75 m | 0.5–2%           |
| Legendary | 100 m | < 0.5%           |

- **Daily climb:** 7 prompts a day, the same for everyone, new at midnight Toronto time, 25
  seconds each. The server keeps the clock. Wrong guesses only cost time; your first correct
  answer locks in, and you see what share of players said the same thing. UC Tower is 250 m in game metres; above
  it the camera rises over campus, the Thames and downtown London. Enter a name to play.
  Afterwards you see your rank, the share of players you beat, and a bar chart of everyone's
  totals with the average marked. Share your climb as an emoji grid. A one-time goose code
  moves you to another laptop or phone.
- **Leaderboard:** today's finished runs and an all-time total of every metre climbed. Today's
  leaders and the average also appear as flags on the tower while you play.
- **School spirit:** JW the Mustang cheers your big answers, the campus behind the tower has
  Middlesex College (its clock shows the real time), Talbot, the Social Science Centre, Alumni
  Hall, the UCC, Weldon and Western Alumni Stadium, and the tower is covered in stickers.
  All art is original; no official logos are used.
- **Goose Chase:** live rooms for up to 12 friends. Every player is a goose on the tower;
  the whole room climbs at once when a round is revealed, with +10 m for an answer nobody
  else in the room gave.

> A student-made fan project. Not affiliated with or endorsed by Western University.

## Quick start

Requires Node 24 (see `.nvmrc`).

```bash
npm install
npm run dev            # web app on http://localhost:3000 (no database needed)
npm run dev:chase   # multiplayer worker on ws://localhost:8787 (second terminal)
npm test
```

With no `DATABASE_URL`, the game reads the compiled answers bundle and keeps no stats. To use
Postgres locally or on [Neon](https://neon.tech):

```bash
cp .env.example .env               # set DATABASE_URL
cp apps/web/.env.example apps/web/.env.local   # same DATABASE_URL for the web app
npm run db:migrate
npm run db:seed
```

## Repository layout

| Path                              | What it is                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------- |
| `packages/core`                   | Shared logic: normalization, fuzzy matching, tiers, daily schedule, protocol |
| `pipeline/`                       | Offline content pipeline: validate prompts, compute tiers, seed Postgres     |
| `pipeline/content/prompts/*.json` | **The prompts and answers.** Edit these to change the game                   |
| `apps/web`                        | Next.js app (Vercel): game pages and the `/api/*` routes                     |
| `workers/chase`                   | Cloudflare Worker + Durable Objects for live rooms                           |
| `db/migrations`                   | Postgres schema                                                              |
| `docs/ARCHITECTURE.md`            | How matching, rarity scoring, and multiplayer work                           |
| `docs/SCALING.md`                 | How it holds up under many players: caching, limits, load test results       |
| `scripts/load-test.mjs`           | Simulates hundreds of players playing full runs at once                      |

## Adding or fixing answers

1. Edit a file in `pipeline/content/prompts/` (or add a new one; the file name must equal its `id`).
2. `npm run content:compile` validates everything and rewrites `packages/core/data/answer-sets.json`.
3. Commit both. CI fails if the compiled bundle is out of date.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the content rules and the optional Claude-assisted
drafting scripts.

## Deploying

- **Web (Vercel):** import the repo, set the root directory to `apps/web`, and set
  `DATABASE_URL` (Neon pooled URL) and `NEXT_PUBLIC_CHASE_URL` (e.g.
  `wss://goose-chase.<you>.workers.dev`). For a public launch also set
  `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (a free Upstash Redis database) so
  rate limits hold across every server instance. See [docs/SCALING.md](docs/SCALING.md).
- **Chase (Cloudflare):** set `ALLOWED_ORIGINS` in `workers/chase/wrangler.jsonc` to your
  site's origin, then `npm run deploy -w @goose/chase`.
- **Database (Neon):** run `npm run db:migrate && npm run db:seed` against it after each content
  change, and schedule `npm run db:recalibrate -w @goose/pipeline` nightly so tiers learn from
  real play.
