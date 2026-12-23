import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const PIPELINE_DIR = path.resolve(here, "..");
export const REPO_ROOT = path.resolve(PIPELINE_DIR, "..");
export const PROMPTS_DIR = path.join(PIPELINE_DIR, "content", "prompts");
export const ESTIMATES_DIR = path.join(PIPELINE_DIR, "content", "estimates");
export const REVIEW_DIR = path.join(PIPELINE_DIR, "content", "review");
export const WORDFREQ_FILE = path.join(PIPELINE_DIR, "content", "wordfreq.tsv");
export const BUNDLE_FILE = path.join(REPO_ROOT, "packages", "core", "data", "answer-sets.json");
export const MIGRATIONS_DIR = path.join(REPO_ROOT, "db", "migrations");
