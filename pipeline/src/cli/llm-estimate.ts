/**
 * Draft rarity estimates with Claude for answers that have no author tier.
 *   npm run llm:estimate -w @darkhorse/pipeline -- <prompt-id> [...]
 *   npm run llm:estimate -w @darkhorse/pipeline -- --all
 * Writes content/estimates/<prompt-id>.json. Review it, then compile.
 * Author tiers always win over estimates; estimates only fill gaps.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { compileContent } from "../compile";
import { estimateShares, MODEL } from "../llm";
import { loadPrompts } from "../load";
import { ESTIMATES_DIR } from "../paths";
import type { EstimateFile } from "../schema";

const args = process.argv.slice(2);
const sources = await loadPrompts();
// Compile without estimates, tolerating missing tiers, just to get ids and aliases.
const compiled = compileContent({
  prompts: sources.map((p) => ({
    ...p,
    answers: p.answers.map((a) => ({ ...a, tier: a.tier ?? "canter" })),
  })),
}).prompts;

const targets = args.includes("--all") ? compiled : compiled.filter((p) => args.includes(p.id));
if (targets.length === 0) {
  console.error(
    `Usage: llm:estimate -- <prompt-id...> | --all\nKnown ids: ${compiled.map((p) => p.id).join(", ")}`,
  );
  process.exit(1);
}

await mkdir(ESTIMATES_DIR, { recursive: true });
for (const prompt of targets) {
  process.stdout.write(`Estimating ${prompt.id}... `);
  const shares = await estimateShares(prompt);
  const file: EstimateFile = {
    promptId: prompt.id,
    model: MODEL,
    generatedAt: new Date().toISOString(),
    shares,
  };
  await writeFile(
    path.join(ESTIMATES_DIR, `${prompt.id}.json`),
    `${JSON.stringify(file, null, 2)}\n`,
  );
  console.log("done");
}
