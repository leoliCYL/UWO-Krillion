/**
 * Ask Claude for missing answers, nicknames, and doubtful entries.
 *   npm run llm:suggest -w @darkhorse/pipeline -- <prompt-id>
 * Writes content/review/<prompt-id>.suggestions.json for a human to merge by hand.
 * Nothing is added to the game automatically.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { suggestImprovements } from "../llm";
import { loadAndCompile } from "../load";
import { REVIEW_DIR } from "../paths";

const id = process.argv[2];
const { prompts } = await loadAndCompile();
const prompt = prompts.find((p) => p.id === id);
if (!prompt) {
  console.error(
    `Usage: llm:suggest -- <prompt-id>\nKnown ids: ${prompts.map((p) => p.id).join(", ")}`,
  );
  process.exit(1);
}

const suggestions = await suggestImprovements(prompt);
await mkdir(REVIEW_DIR, { recursive: true });
const out = path.join(REVIEW_DIR, `${prompt.id}.suggestions.json`);
await writeFile(out, `${JSON.stringify(suggestions, null, 2)}\n`);
console.log(
  `${suggestions.newAnswers.length} new answers, ${suggestions.newAliases.length} alias updates, ${suggestions.doubtful.length} doubtful. Review ${path.relative(process.cwd(), out)}.`,
);
