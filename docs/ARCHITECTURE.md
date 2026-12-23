# Architecture

Goose Climb is three small deployables around one shared package:

```mermaid
flowchart LR
  subgraph offline["Offline (your laptop / CI)"]
    SRC["pipeline/content/prompts/*.json"] --> COMPILE["content:compile"]
    LLM["llm:suggest / llm:estimate<br/>(Claude, human-reviewed)"] -.drafts.-> SRC
    WF["wordfreq (optional)"] -.zipf.-> COMPILE
    COMPILE --> BUNDLE["packages/core/data/answer-sets.json"]
    COMPILE --> SEED["db:seed"]
  end
  BUNDLE --> WEB["apps/web (Vercel)<br/>/api/daily, /api/guess"]
  BUNDLE --> DO["workers/chase<br/>(Cloudflare Durable Objects)"]
  SEED --> PG[("Postgres (Neon)")]
  WEB <--> PG
  PG --> RECAL["db:recalibrate (nightly)"] --> PG
  BROWSER["Browser"] --> WEB
  BROWSER <-- WebSocket --> DO
```

No LLM runs while people play. Every answer list and tier is decided ahead of time, and a guess
is checked with string matching against a pre-built index. That keeps validation fast and the
hosting cost close to zero.

## 1. Data model and fuzzy matching

### Schema (`db/migrations/0001_init.sql`)

| Table           | Purpose                                                                                                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prompts`       | One row per prompt. `active` lets content be retired without deleting history.                                                                                                                      |
| `answers`       | `(prompt_id, id)` key. `aliases TEXT[]`, `prior_tier` (from content), `tier` (live), `locked`.                                                                                                      |
| `daily_sets`    | Optional curated schedule (`day → prompt_ids[]`). Days without a row use the rotation.                                                                                                              |
| `players`       | Guest UUID from a cookie; `firebase_uid` is reserved for linking accounts later.                                                                                                                    |
| `guesses`       | One **final** result per player per prompt: the locked-in answer, or a timeout (`answer_id NULL`). A partial unique index on `(player_id, day, prompt_id)` for daily mode makes replays impossible. |
| `missed_inputs` | Wrong guesses aggregated by normalized text: the to-do list for missing answers and aliases.                                                                                                        |
| `daily_scores`  | Running daily totals per player, updated in the same transaction as each locked-in answer (`0003_scale.sql`; it was a view before).                                                                 |
| `player_totals` | Running all-time totals per player.                                                                                                                                                                 |
| `round_starts`  | When each player first opened each prompt. The server's clock decides when a round is over.                                                                                                         |

Two tier columns are the key idea. `prior_tier` is what the content says. `tier` is what players
see. Recalibration moves `tier`; reseeding resets it only if the author changed the content
tier, or the answer is `locked`.

### Matching (`packages/core/src/matcher.ts`)

Every alias and every guess goes through `normalize()`:

1. Unicode NFKD, then strip accents (`Café` → `cafe`), lowercase.
2. Delete apostrophes and periods (`King's` → `kings`, `D.B.` → `db`).
3. `&`/`+` → `and`; other punctuation → space; collapse spaces.
4. Fold spelling variants token by token (`center` → `centre`, `theater` → `theatre`).
5. Drop a leading `the` (`The Spoke` → `spoke`).

`buildMatcher()` indexes each prompt's answers twice: by normalized key, and by a **compact** key
with spaces removed. A guess is then tried in order:

1. **Exact key**: O(1) map lookup.
2. **Exact compact key**: catches spacing mistakes (`Middle sex College`).
3. **Typo pass**: optimal-string-alignment distance (Levenshtein plus adjacent transpositions,
   so `Wledon` costs 1) against every compact key of the prompt. The edit budget depends on
   length: 0 edits up to 3 characters (so `UC` never becomes `MC`), 1 up to 5, 2 up to 10, then 3.
   The distance function bails out early once a row exceeds the budget.

If two **different** answers tie for the best match at any stage, the guess is `ambiguous` and
scores nothing. The player is told to be more specific, and the server deliberately doesn't say
which answers were close (that would leak them). The compile step refuses content where one alias
reaches two answers, so ties only happen on typos.

Prompts have tens of answers, so the typo pass is a few hundred cheap comparisons; no trigram
index or search engine is needed. If a prompt ever reaches thousands of answers, add a
BK-tree or a first-letter bucket before reaching for anything heavier.

## 2. Goose Chase: live rooms on Durable Objects

`workers/chase/src/index.ts` is the Worker. It validates the room code (5 characters, no
look-alikes), checks the `Origin` header against `ALLOWED_ORIGINS`, and forwards the WebSocket
upgrade to the Durable Object for that code (`idFromName(code)`). Every player in a room
therefore reaches the same single-threaded object, with no locks or external state store.

**Room lifecycle.** `?create=1` creates the room on first connect; joining an unknown code
gets an error message and close code 4404. The first player is host; if the host disconnects,
the longest-connected player takes over.

**Hibernation.** The object uses `ctx.acceptWebSocket()` (the Hibernation API), so between
messages it can be evicted from memory while sockets stay open. Consequences, all handled:

- State is a plain JSON object in `ctx.storage`, reloaded lazily after eviction.
- Each socket's player id is stored with `serializeAttachment()`.
- Timers are **alarms**, not `setTimeout`: `schedule()` sets the alarm to the end of the current
  phase, or to an idle-cleanup time when nobody is connected (rooms are wiped after 15 idle
  minutes).

**Rules are pure functions** in `room.ts` (`joinRoom`, `startGame`, `submitAnswer`, `advance`,
`roomView`), unit-tested without any Cloudflare runtime. `advance()` catches up through several
phases if an alarm fires late. A round ends early once every connected player has locked in.

**Protocol** (`packages/core/src/chase.ts`): the client sends `join`, `start` or `answer`.
The server broadcasts `state` (a `RoomView`) after every change, and sends `feedback` privately
to the player who answered. `RoomView.endsInMs` is a duration, not a timestamp, so client clock
skew doesn't matter. Other players' answers are only included during `reveal`.

**Run it locally:** `npm run dev:chase`, then open two browser windows on
`http://localhost:3000/chase`.

## 3. Rarity pipeline

Tiers come from the share of players expected to give an answer:

| Tier      | Climb (points) | Share of players |
| --------- | -------------: | ---------------- |
| Common    |           10 m | ≥ 15%            |
| Uncommon  |           25 m | 6–15%            |
| Rare      |           50 m | 2–6%             |
| Epic      |           75 m | 0.5–2%           |
| Legendary |          100 m | < 0.5%           |

Seven prompts give 70–700 m. Reaching the top of UC Tower (250 m) takes mostly Rare answers or
better. Migration `0002_rarity_tiers.sql` renames the old enum values (gaggle, waddle, honk,
wingspan, golden) in place, so stored guesses keep their tier.

**One Legendary per prompt.** Every prompt has exactly one Legendary answer, the single
least-known one. Manual prompts must name it (compile fails otherwise). For prompts graded by
numbers, `withOneLegendary()` (`packages/core/src/tiers.ts`) keeps the lowest-scoring answer
as Legendary and moves any other would-be Legendary to Epic. Recalibration applies the same
rule, so play data can move the Legendary to a different answer but never create a second.

`content:compile` picks each answer's tier from the strongest available signal:

1. **`locked`**: an author-pinned tier. Never changes.
2. **Word frequency** (`"rarity": "wordfreq"`): answers ranked by Zipf frequency from the open
   [`wordfreq`](https://github.com/rspeer/wordfreq) dataset, then bucketed by rank (top 10%
   Common, next 20% Uncommon, 30% Rare, 25% Epic, last 15% Legendary). This is good for
   everyday-vocabulary prompts and bad for campus-specific ones, so the seed prompts don't use it.
3. **Popularity** (`"rarity": "popularity"`): a real number per answer with a cited source,
   such as residence beds or city population. Share = popularity ÷ total, then
   `tierFromShare()`.
4. **Author tier**: the curator's estimate in the prompt file.
5. **LLM estimate**: `llm:estimate` asks Claude (`claude-opus-5-5`, structured JSON output,
   server-side refusal fallback) what fraction of 1,000 Western students would name each
   answer, normalizes the fractions to sum to 1, and saves them for review. These only fill
   answers with no author tier.

Compile also adds safe generated aliases (`Chemistry Building` → `Chemistry`,
`Western Student Recreation Centre` → `Student Recreation Centre`), dropping any that would
collide. It then writes a deterministic bundle with a content hash, which CI checks is committed.

**Learning from play** (`db:recalibrate`, run nightly). Once a prompt has at least 100
locked-in answers, each unlocked answer's share is smoothed toward its prior:

```
share = (picks + 30 × typicalShare(prior_tier)) / (total + 30)
tier  = tierFromShare(share)
```

The 30 pseudo-guesses keep a handful of early players from swinging a tier. With real traffic,
the data wins. This is the main rarity signal for Western-specific prompts: the content tiers
are only a starting point.

## Security notes and known gaps

- Answers never reach the browser before a round is final: `/api/daily` sends prompts only, and
  `/api/guess` includes the reveal only in final responses.
- The daily timer is enforced by the server: `/api/round` records when a prompt was first
  opened, and an answer more than 25 s (+2 s grace) later locks in as a timeout.
- One-result-per-prompt is enforced per guest cookie. Clearing cookies allows a replay under a
  new name (names are unique, so not under the same one). Rate limits slow scripts down; add
  sign-in or Cloudflare Turnstile if cheating becomes a problem. See
  [SCALING.md](SCALING.md) for limits, goose codes and load test results.
- Display names go through `checkDisplayName` (`packages/core/src/names.ts`): normalized, 2–20
  characters from a small allowed set, and checked against a blocklist that also catches
  spacing and leetspeak. It is a filter, not moderation.
- Chase limits each socket to bursts of 8 messages, refilled at 4 a second, on top of the
  12-player cap and the 80-character answer limit.

## Names, leaderboard and stats

- **`/api/player`** reads and sets the guest's display name (cookie-identified, stored in
  `players.display_name`, unique ignoring case). The client asks for a name before the first
  daily prompt. **`/api/player/code`** issues a one-time goose code and
  **`/api/player/claim`** redeems it on another device.
- **`/api/round`** opens a prompt and returns the time left on the server's clock.
- **`/api/leaderboard?scope=today|all`** returns the top 25 plus your own row. `today` counts
  only finished runs (an answer for every prompt), so half-played runs don't crowd the board.
  `all` sums every daily metre you've climbed and shows days played.
- **`/api/stats`** summarizes today's finished runs: players, average, median, best, a
  histogram in 50 m bins (`summarizeScores`), and your rank and the share of players you beat
  (`standingOf`). Both helpers live in `packages/core/src/stats.ts` with tests. A locked-in
  answer's response also says what share of today's players gave the same answer.
- All of it lives in `apps/web/src/lib/server/store.ts`. With no `DATABASE_URL`, the same
  functions keep state in memory (`globalThis`), which resets when the dev server restarts.

## Game client

The UI is a game screen, not a web page: a full-viewport illustrated scene with HUD and panels
layered on top (`apps/web/src/game`). Everything is drawn as vectors on one canvas at the
device pixel ratio, in world metres (`world.ts` holds the shared view maths).

- **`scene.ts`** (`GooseScene`) owns the camera, the climbers, tower markers (today's leaders
  and the average), ambient flocks and planes, and per-tier landing effects. Epic and Legendary
  answers flash and shake the screen; Legendary adds light rays and confetti. It emits `pass`
  events when your goose climbs past a marker.
- **`sky.ts`** shifts from day to sunset to night with altitude, with parallax clouds.
- **`city.ts`** draws London, Ontario as a perspective ground plane: both branches of the
  Thames, the main roads, houses, trees and the downtown skyline. The horizon rises as the
  camera climbs, and labels fade in above the tower.
- **`tower.ts`** draws the Collegiate Gothic UC Tower: buttresses, the great window, belfry,
  battlements, pinnacles, flag and height plaques every 25 m. **`campus.ts`** draws the UC wings,
  the lawn, lamps, students and grazing geese. **`goose.ts`** draws the goose in its t-shirt
  (12 shirt colours for multiplayer). **`fx.ts`** holds the particle and screen effects.
- **`landmarks.ts`** draws campus buildings behind the tower: Talbot College, the Social
  Science Centre and Alumni Hall on the left; Middlesex College (with a clock showing the real
  time), the UCC, Weldon Library and Western Alumni Stadium on the right. **`city.ts`** adds
  the stadium's field to the London ground plane.
- **`mustang.ts`** draws JW, an original take on the Mustangs mascot (named for J.W. Little).
  JW stands on the lawn and jumps in to cheer Epic and Legendary answers.
- **`stickers.ts`** puts original Western-spirit stickers on the tower: goose crossing,
  Purple & Proud, a pixel mustang, Go Stangs pennant, Est. 1878, 8× Vanier, Homecoming, W and
  Forest City. No official logos.
- Some passing flocks fly behind the tower (smaller and fainter, drawn before it) and some in
  front.
- **`GameScene.tsx`** wraps the scene for React. Effects go through a ref (`climb`, `confused`,
  `sad`, `cheer`, `say`). Call `climb()` _before_ the new height reaches the `climbers` prop;
  otherwise the scene snaps the goose into place instead of animating.
- **`audio.ts`** synthesizes honks, wing whooshes, ticks and tier jingles with WebAudio (no
  audio files). Mute is stored in `localStorage`.
