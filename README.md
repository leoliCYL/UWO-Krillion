# Goose Climb: Western trivia

A pixel-art rarity trivia game about Western University. Your goose, in a Western-purple
t-shirt, climbs University College tower. Each prompt, like _"Name a building on Western's
main campus"_, has many correct answers. The fewer players who would think of yours, the
higher you climb: **Gaggle** answers move you 4 m, a **Golden Goose** flies you 100 m.

| Tier         | Climb | Share of players |
| ------------ | ----: | ---------------- |
| Gaggle       |   4 m | ≥ 15%            |
| Waddle       |  10 m | 6–15%            |
| Honk         |  25 m | 2–6%             |
| Wingspan     |  50 m | 0.5–2%           |
| Golden Goose | 100 m | < 0.5%           |

- **Daily climb:** 5 prompts a day, the same for everyone, 25 seconds each. Wrong guesses
  only cost time; your first correct answer locks in. UC Tower is 250 m in game metres, so
  topping it takes mostly rare answers. Share your climb as an emoji grid.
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
| `apps/web`                        | Next.js app (Vercel): pages and the `/api/daily`, `/api/guess` routes        |
| `workers/chase`                   | Cloudflare Worker + Durable Objects for live rooms                           |
| `db/migrations`                   | Postgres schema                                                              |
| `docs/ARCHITECTURE.md`            | How matching, rarity scoring, and multiplayer work                           |

## Adding or fixing answers

1. Edit a file in `pipeline/content/prompts/` (or add a new one; the file name must equal its `id`).
2. `npm run content:compile` validates everything and rewrites `packages/core/data/answer-sets.json`.
3. Commit both. CI fails if the compiled bundle is out of date.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the content rules and the optional Claude-assisted
drafting scripts.

## Deploying

- **Web (Vercel):** import the repo, set the root directory to `apps/web`, and set
  `DATABASE_URL` (Neon pooled URL) and `NEXT_PUBLIC_CHASE_URL` (e.g.
  `wss://goose-chase.<you>.workers.dev`).
- **Chase (Cloudflare):** set `ALLOWED_ORIGINS` in `workers/chase/wrangler.jsonc` to your
  site's origin, then `npm run deploy -w @goose/chase`.
- **Database (Neon):** run `npm run db:migrate && npm run db:seed` against it after each content
  change, and schedule `npm run db:recalibrate -w @goose/pipeline` nightly so tiers learn from
  real play.
