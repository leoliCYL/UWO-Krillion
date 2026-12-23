import { existsSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./paths";

/** Load the repo-root .env into process.env (existing variables win). */
const file = path.join(REPO_ROOT, ".env");
if (existsSync(file)) process.loadEnvFile(file);
