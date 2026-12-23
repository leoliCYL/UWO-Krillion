import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  EstimateFileSchema,
  SourcePromptSchema,
  type EstimateFile,
  type SourcePrompt,
} from "./schema";
import { ESTIMATES_DIR, PROMPTS_DIR, WORDFREQ_FILE } from "./paths";
import { parseZipfTable, type ZipfTable } from "./wordfreq";
import { ContentError, compileContent, type CompileResult } from "./compile";

async function jsonFiles(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  return (await readdir(dir))
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => path.join(dir, f));
}

export async function loadPrompts(): Promise<SourcePrompt[]> {
  const problems: string[] = [];
  const prompts: SourcePrompt[] = [];
  for (const file of await jsonFiles(PROMPTS_DIR)) {
    const name = path.basename(file);
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(file, "utf8"));
    } catch (error) {
      problems.push(`${name}: invalid JSON (${(error as Error).message})`);
      continue;
    }
    const parsed = SourcePromptSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        problems.push(`${name}: ${issue.path.join(".") || "(root)"}: ${issue.message}`);
      }
      continue;
    }
    if (`${parsed.data.id}.json` !== name) {
      problems.push(`${name}: file name must match its id ("${parsed.data.id}.json")`);
    }
    prompts.push(parsed.data);
  }
  if (problems.length > 0) throw new ContentError(problems);
  return prompts;
}

export async function loadEstimates(): Promise<Map<string, EstimateFile>> {
  const map = new Map<string, EstimateFile>();
  for (const file of await jsonFiles(ESTIMATES_DIR)) {
    const parsed = EstimateFileSchema.parse(JSON.parse(await readFile(file, "utf8")));
    map.set(parsed.promptId, parsed);
  }
  return map;
}

export async function loadZipf(): Promise<ZipfTable | undefined> {
  if (!existsSync(WORDFREQ_FILE)) return undefined;
  return parseZipfTable(await readFile(WORDFREQ_FILE, "utf8"));
}

export async function loadAndCompile(): Promise<CompileResult> {
  const [prompts, estimates, zipf] = await Promise.all([
    loadPrompts(),
    loadEstimates(),
    loadZipf(),
  ]);
  return compileContent({ prompts, estimates, zipf });
}
