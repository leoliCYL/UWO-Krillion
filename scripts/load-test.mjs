#!/usr/bin/env node
/**
 * Load test: many geese playing today's full daily run at once.
 *
 *   node scripts/load-test.mjs [--base http://localhost:3100] [--players 500]
 *                              [--concurrency 100] [--ips 25]
 *
 * Each virtual player has its own cookie and plays like a person would:
 * fetch the prompts, pick a name, then for each prompt open the round, make
 * a wrong guess and a right one, and finally look at the leaderboard and
 * stats. Players share --ips addresses (sent as X-Forwarded-For) the way
 * students on campus Wi-Fi share a few public IPs.
 *
 * Point it at a staging deploy, never production: it writes real rows.
 * Rate limits apply, so with Upstash configured keep --players per IP
 * under the new-player limit (300 per 10 minutes).
 */
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(" ")
    .split("--")
    .filter(Boolean)
    .map((s) => s.trim().split(/\s+/)),
);
const BASE = args.base ?? "http://localhost:3100";
const PLAYERS = Number(args.players ?? 500);
const CONCURRENCY = Number(args.concurrency ?? 100);
const IPS = Number(args.ips ?? 25);

const bundle = JSON.parse(
  readFileSync(new URL("../packages/core/data/answer-sets.json", import.meta.url), "utf8"),
);
const answersById = new Map(bundle.prompts.map((p) => [p.id, p.answers]));

const timings = new Map(); // endpoint -> ms[]
const statuses = new Map(); // "endpoint status" -> count

async function call(player, name, path, body) {
  const started = performance.now();
  let status = 0;
  let data = null;
  try {
    const res = await fetch(BASE + path, {
      method: body ? "POST" : "GET",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": player.ip,
        ...(player.cookie ? { cookie: player.cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    status = res.status;
    const set = res.headers.get("set-cookie");
    if (set) player.cookie = set.split(";")[0];
    data = await res.json().catch(() => null);
  } catch {
    status = -1;
  }
  const ms = performance.now() - started;
  if (!timings.has(name)) timings.set(name, []);
  timings.get(name).push(ms);
  const key = `${name} ${status}`;
  statuses.set(key, (statuses.get(key) ?? 0) + 1);
  return { status, data };
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const run = Date.now().toString(36);
let scored = 0;

async function playOne(i) {
  const player = {
    ip: `100.64.${Math.floor((i % IPS) / 250)}.${(i % IPS) % 250}`,
    cookie: "",
    points: 0,
  };
  const daily = await call(player, "GET /api/daily", "/api/daily");
  if (daily.status !== 200) return false;
  await call(player, "POST /api/player", "/api/player", { name: `Load ${run} ${i}` });
  for (const prompt of daily.data.prompts) {
    await call(player, "POST /api/round", "/api/round", {
      day: daily.data.day,
      promptId: prompt.id,
    });
    await call(player, "POST /api/guess", "/api/guess", {
      day: daily.data.day,
      promptId: prompt.id,
      input: "definitely not an answer",
    });
    const answer = pick(answersById.get(prompt.id) ?? [{ display: "?" }]);
    const res = await call(player, "POST /api/guess", "/api/guess", {
      day: daily.data.day,
      promptId: prompt.id,
      input: answer.display,
    });
    if (res.data?.outcome?.kind === "correct") player.points += res.data.outcome.points;
    if (res.status !== 200 || !res.data?.final) return false;
  }
  scored += player.points;
  await call(player, "GET /api/leaderboard", "/api/leaderboard?scope=today");
  await call(player, "GET /api/stats", "/api/stats");
  return true;
}

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

console.log(`${PLAYERS} players, ${CONCURRENCY} at a time, sharing ${IPS} IPs, against ${BASE}\n`);
const started = performance.now();
let next = 0;
let finished = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < PLAYERS) {
      if (await playOne(next++)) finished++;
    }
  }),
);
const seconds = (performance.now() - started) / 1000;

let requests = 0;
console.log("endpoint                 count    p50    p95    p99    max  (ms)");
for (const [name, list] of [...timings].sort()) {
  const sorted = list.sort((a, b) => a - b);
  requests += sorted.length;
  const f = (n) => n.toFixed(0).padStart(6);
  console.log(
    `${name.padEnd(22)} ${String(sorted.length).padStart(6)} ${f(pct(sorted, 0.5))} ${f(pct(sorted, 0.95))} ${f(pct(sorted, 0.99))} ${f(sorted.at(-1))}`,
  );
}
console.log("\nstatus codes:");
for (const [key, count] of [...statuses].sort()) console.log(`  ${key}: ${count}`);
console.log(
  `\n${finished}/${PLAYERS} full runs in ${seconds.toFixed(1)} s · ${(requests / seconds).toFixed(0)} requests/s · ${((finished * 60) / seconds).toFixed(0)} runs/min · ${scored} points scored`,
);
process.exit(finished === PLAYERS ? 0 : 1);
