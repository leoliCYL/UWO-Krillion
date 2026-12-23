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

/** Named heights shown as the goose climbs. Past the tower the view opens up over London, Ontario. */
export const ALTITUDE_ZONES: readonly { from: number; name: string }[] = [
  { from: 0, name: "UC Hill" },
  { from: 25, name: "Front steps" },
  { from: 75, name: "Memorial windows" },
  { from: 150, name: "The belfry" },
  { from: 215, name: "Battlements" },
  { from: TOWER_HEIGHT_M, name: "Top of UC Tower" },
  { from: 300, name: "Over Western's campus" },
  { from: 360, name: "Above the Thames" },
  { from: 420, name: "Over downtown London" },
  { from: 480, name: "Forest City skies" },
  { from: 540, name: "Westernillion heights" },
];

export function altitudeZone(metres: number): string {
  let name = ALTITUDE_ZONES[0]!.name;
  for (const zone of ALTITUDE_ZONES) if (metres >= zone.from) name = zone.name;
  return name;
}
