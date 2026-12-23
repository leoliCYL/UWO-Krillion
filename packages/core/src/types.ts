import type { TierId } from "./tiers";

/** One accepted answer to a prompt. */
export interface Answer {
  /** Stable id, unique within its prompt (a slug of the display name). */
  id: string;
  /** How the answer is shown to players. */
  display: string;
  /** Extra spellings / abbreviations that count as this answer. Display is always accepted too. */
  aliases: string[];
  /** Rarity tier. */
  tier: TierId;
}

/** A prompt and every answer we accept for it. */
export interface AnswerSet {
  id: string;
  prompt: string;
  category: string;
  answers: Answer[];
}

/** The compiled content file the pipeline produces and the web app / worker read. */
export interface CompiledBundle {
  version: 1;
  /** sha256 of the source content; changes whenever any prompt changes. */
  contentHash: string;
  prompts: AnswerSet[];
}

/** A prompt as sent to the browser: never includes the answers. */
export interface PublicPrompt {
  id: string;
  prompt: string;
  category: string;
  answerCount: number;
}

export function toPublicPrompt(set: AnswerSet): PublicPrompt {
  return {
    id: set.id,
    prompt: set.prompt,
    category: set.category,
    answerCount: set.answers.length,
  };
}
