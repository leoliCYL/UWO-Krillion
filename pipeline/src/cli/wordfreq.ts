/**
 * Refresh content/wordfreq.tsv for prompts with "rarity": "wordfreq".
 * Needs Python 3 with the `wordfreq` package:  pip install wordfreq
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { loadPrompts } from "../load";
import { PIPELINE_DIR, WORDFREQ_FILE } from "../paths";

const prompts = (await loadPrompts()).filter((p) => p.rarity === "wordfreq");
const terms = [...new Set(prompts.flatMap((p) => p.answers.map((a) => a.display)))].sort();
if (terms.length === 0) {
  console.log('No prompts use "rarity": "wordfreq". Nothing to do.');
  process.exit(0);
}

const python = process.env.PYTHON ?? "python3";
const script = path.join(PIPELINE_DIR, "scripts", "wordfreq_export.py");
const result = spawnSync(python, [script, "--out", WORDFREQ_FILE], {
  input: terms.join("\n"),
  stdio: ["pipe", "inherit", "inherit"],
});
if (result.error || result.status !== 0) {
  console.error(`\nCould not run ${python}. Install the dataset with: pip install wordfreq`);
  process.exit(result.status ?? 1);
}
console.log(`Scored ${terms.length} terms. Now run: npm run content:compile`);
