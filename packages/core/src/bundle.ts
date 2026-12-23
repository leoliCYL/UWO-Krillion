import data from "../data/answer-sets.json";
import type { CompiledBundle } from "./types";

/** The compiled answer sets, produced by `npm run content:compile`. */
export const bundle = data as CompiledBundle;
