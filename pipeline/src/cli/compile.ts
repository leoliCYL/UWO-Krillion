/**
 * Validate content and write packages/core/data/answer-sets.json.
 *   npm run content:compile          write the bundle
 *   npm run content:check            fail if the committed bundle is out of date (CI)
 */
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ContentError, serializeBundle } from "../compile";
import { loadAndCompile } from "../load";
import { BUNDLE_FILE, REPO_ROOT } from "../paths";

const check = process.argv.includes("--check");

try {
  const { bundle, warnings } = await loadAndCompile();
  for (const warning of warnings) console.warn(`warning: ${warning}`);
  const output = serializeBundle(bundle);
  const relative = path.relative(REPO_ROOT, BUNDLE_FILE);

  if (check) {
    const current = existsSync(BUNDLE_FILE) ? await readFile(BUNDLE_FILE, "utf8") : "";
    if (current !== output) {
      console.error(
        `${relative} is out of date. Run \`npm run content:compile\` and commit the result.`,
      );
      process.exit(1);
    }
    console.log(`${relative} is up to date (${bundle.prompts.length} prompts).`);
  } else {
    await writeFile(BUNDLE_FILE, output);
    const answers = bundle.prompts.reduce((n, p) => n + p.answers.length, 0);
    console.log(`Wrote ${relative}: ${bundle.prompts.length} prompts, ${answers} answers.`);
  }
} catch (error) {
  if (error instanceof ContentError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
