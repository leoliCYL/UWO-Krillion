/** Product name. Change it here; the web app reads it everywhere. */
export const APP_NAME = "Goose Climb";
export const APP_TAGLINE = "Climb UC Tower with answers nobody else thinks of.";

/** Seconds a player has to answer each prompt. */
export const ROUND_SECONDS = 25;

/** Prompts in one day's climb. */
export const DAILY_PROMPT_COUNT = 5;

/** The daily puzzle flips at midnight in London, Ontario. */
export const GAME_TIME_ZONE = "America/Toronto";

/** Longest answer we will try to match (characters, before normalization). */
export const MAX_ANSWER_LENGTH = 80;

/** Height of UC Tower's flagpole in game metres. Climbing past it means flying above campus. */
export const TOWER_HEIGHT_M = 250;

/** Named heights shown as the goose climbs. */
export const ALTITUDE_ZONES: readonly { from: number; name: string }[] = [
  { from: 0, name: "UC Hill" },
  { from: 30, name: "Front windows" },
  { from: 90, name: "Memorial tower" },
  { from: 170, name: "The belfry" },
  { from: 225, name: "Battlements" },
  { from: TOWER_HEIGHT_M, name: "Top of UC!" },
  { from: 320, name: "Above the geese" },
  { from: 420, name: "Cloud nine" },
  { from: 500, name: "Low orbit" },
];

export function altitudeZone(metres: number): string {
  let name = ALTITUDE_ZONES[0]!.name;
  for (const zone of ALTITUDE_ZONES) if (metres >= zone.from) name = zone.name;
  return name;
}
