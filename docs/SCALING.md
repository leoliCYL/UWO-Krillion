# Scaling: many geese, many laptops

How Goose Climb stays fast and fair when a lot of students play at once from different
laptops, phones and networks. The short version: the servers keep no state, the database does
a little constant work per answer, everything everyone shares is cached, and every limit is
keyed to the right thing.

```mermaid
flowchart LR
  B["Browsers<br/>(any device, any IP)"] -->|/api/daily| CDN["Vercel CDN<br/>cached until Toronto midnight"]
  CDN --> FN
  B -->|round, guess, player,<br/>leaderboard, stats| FN["Vercel Functions<br/>(stateless, scale out)"]
  FN -->|rate limits| R[("Upstash Redis<br/>(optional)")]
  FN -->|pooled| PG[("Neon Postgres<br/>PgBouncer pooler")]
  B <-->|WebSocket| DO["Cloudflare Durable Objects<br/>one per Chase room"]
```

## What happens per request

| Request                | Work on the server                                                                                       | Cached                                |
| ---------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `GET /api/daily`       | Today's 7 prompt texts. Same for everyone.                                                               | CDN, up to 5 min, never past midnight |
| `POST /api/round`      | One insert-or-read of `round_starts`. The server's clock starts the 25 s timer.                          | No                                    |
| `POST /api/guess`      | Match in memory. A miss writes nothing. A lock-in is one transaction: guess + two running-total upserts. | Answer shares 30 s per instance       |
| `GET /api/leaderboard` | Top 25 from `daily_scores` or `player_totals` (index scan), plus your rank (two counts).                 | Top 25 for 10 s, shared               |
| `GET /api/stats`       | Average, median and histogram over today's finished runs, plus your standing.                            | Summary for 10 s, shared              |

The prompts and answers ship inside the app bundle (`packages/core/data/answer-sets.json`) and
are loaded once per server instance. Checking a guess never touches the database.

### Running totals, not scans

The first version computed leaderboards with a view that summed every guess on every request.
That gets slower every day. Migration `0003_scale.sql` replaces it with two small tables that
are updated in the same transaction as each locked-in answer:

- `daily_scores (day, player_id) → score, answered`
- `player_totals (player_id) → total, days`

A leaderboard is now an index range scan of 25 rows, and "how many scored more than me" is an
index count, however many guesses exist. The migration backfills both tables from existing
guesses, and the load test checks that the totals always equal the sum of the guesses.

### Caching that is safe to share

- `cached(key, ttl, load)` in `apps/web/src/lib/server/cache.ts` keeps results per server
  instance, and **deduplicates in-flight loads**: if 300 requests for the leaderboard arrive
  in the same moment, one query runs and all 300 share it. If the database errors, the last good
  value is served.
- Only data that is the same for everyone is cached (top 25, stats summary, answer shares).
  Your own rank and result are always read fresh.
- `/api/daily` sends `Cache-Control: s-maxage=…`, which is capped at the seconds left until
  midnight in Toronto. The CDN therefore never serves yesterday's prompts after the rollover.

## Many laptops, many IPs: who gets limited

Students on campus Wi-Fi often share a handful of public IP addresses (NAT). Limiting by IP
alone would lock out a whole lecture hall because of one person. So limits are keyed by the
**player cookie**, and IP limits only apply where there is no player yet:

| Limit                 | Key       | Allowance          | Why                                            |
| --------------------- | --------- | ------------------ | ---------------------------------------------- |
| Guesses               | player    | 40 per 10 s        | Fast typists are fine; scripts aren't          |
| Round opens           | player    | 30 per minute      |                                                |
| Name changes          | player    | 6 per hour         |                                                |
| Leaderboard and stats | player    | 120 per minute     |                                                |
| New guest ids         | IP        | 300 per 10 minutes | A lecture hall behind one IP still gets in     |
| Goose code attempts   | IP        | 10 per 10 minutes  | Makes guessing someone else's code impractical |
| Chase messages        | WebSocket | burst 8, 4/s       | Stops a script flooding a room                 |

Limits use **Upstash Redis** over its REST API when `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN` are set, so they hold across all server instances. Without them,
each instance keeps its own counters in memory (fine for development, leaky in production). If
Redis is slow or down, requests are let through after 800 ms rather than blocking the game.

`clientIp()` trusts the first `X-Forwarded-For` entry. Vercel sets this header itself, so it
can't be spoofed there. If you host behind another proxy, make sure it overwrites the header.

## Fair play across devices

- **Server-timed rounds.** `POST /api/round` records when you first opened a prompt. Opening it
  again (refresh, a second tab, a second laptop) never resets the clock. An answer that arrives
  more than 25 s + 2 s of grace after the start is locked in as a timeout. Guessing without
  opening the round is refused.
- **One result per prompt** is a unique index, so a race between two tabs can't record two
  answers. The second request gets the first result back.
- **Goose codes** move you to another device: tap "Play on another device" for a code like
  `K7M3Q-XR9PD`, then type it on the other device (case, spaces and dashes don't matter). Only
  a SHA-256 hash is stored, a code works **once** (it is retired in the same statement that
  claims it), and making a new code retires the old one. The alphabet leaves out look-alikes
  (0/O, 1/I/L). With 31¹⁰ ≈ 8 × 10¹⁴ codes and 10 attempts per IP per 10 minutes, guessing
  one is hopeless.
- **Unique names**, ignoring case, so nobody can pose as someone else on the board. The
  migration keeps the oldest holder of each name and adds a short suffix to newer duplicates.

## Measured: the load test

`scripts/load-test.mjs` simulates players end to end: each has its own cookie, shares one of
`--ips` addresses (to mimic campus NAT), sets a name, and plays all 7 prompts (open the round,
one wrong guess, one right one), then loads the leaderboard and stats. That is 25 requests
per player.

```bash
npm run build && DATABASE_URL=… npx next start -p 3100   # in apps/web
node scripts/load-test.mjs --base http://localhost:3100 --players 1000 --concurrency 200 --ips 40
```

Result on one laptop (a single `next start` process, local Postgres, pool of 5 connections):

| Endpoint               |  Count | p50 ms | p95 ms | p99 ms |
| ---------------------- | -----: | -----: | -----: | -----: |
| `GET /api/daily`       |  1,000 |      5 |    164 |    253 |
| `POST /api/player`     |  1,000 |     63 |    104 |    254 |
| `POST /api/round`      |  7,000 |     55 |     95 |    115 |
| `POST /api/guess`      | 14,000 |    147 |    209 |    249 |
| `GET /api/leaderboard` |  1,000 |     86 |    189 |    218 |
| `GET /api/stats`       |  1,000 |     83 |    174 |    251 |

1,000 of 1,000 full runs finished in 15 s with no errors: about **1,670 requests/s, or 4,000
complete daily runs a minute, from one process**. Every point scored matched across
`guesses`, `daily_scores` and `player_totals`.

### What that means for Western

Western has roughly 40,000 students. Suppose a quarter of them play, and half of those play
in the first hour after midnight: 5,000 runs in an hour is about 85 runs a minute, around 2%
of what one laptop process handled. Even a 20× spike right at midnight stays inside it. In
production, Vercel runs as many function instances as traffic needs, so the web tier isn't
the limit.

The limit is Postgres. Each run makes about 7 write transactions and a few cheap reads.
Neon's pooled endpoint (PgBouncer) lets thousands of short-lived function connections share
a small number of real database connections, which is why `db.ts` uses `prepare: false` and
a pool of 5 per instance. If the database ever becomes the bottleneck, in order:

1. Raise the Neon compute size (more CPU for the same queries); add a read replica for the
   leaderboard and stats reads.
2. Raise the board cache from 10 s to 30–60 s. Nobody notices a leaderboard that is 30 s old.
3. Write lock-ins through a queue (for example Upstash QStash) and update totals in batches.
   Not needed at Western's size.

### Goose Chase

Each room is its own Durable Object: one single-threaded actor holding at most 12 players.
Rooms don't share anything, so 10 rooms or 10,000 rooms cost the same per room. They hibernate
between messages, so idle rooms cost nothing. The per-socket token bucket and the 12-player
cap bound the work any one room can create.

## Operating it

- `GET /api/health` returns `{ ok, db, dbMs }` (503 if the database is down). Point an uptime
  monitor at it.
- Run `npm run db:migrate` before deploying a new version. Migrations are idempotent and run
  in a transaction each.
- Run the load test against a **staging** database, never production: it writes real rows.
- The daily rollover is at 00:00 in Toronto (`GAME_TIME_ZONE` in `packages/core/src/config.ts`). Nothing needs to run at
  midnight: the day is computed from the clock on every request.
