import { describe, expect, it } from "vitest";
import {
  dailyKey,
  secondsUntilNextDay,
  dayNumber,
  gameDayNumber,
  GAME_EPOCH,
  isDailyKey,
  pickDailyPromptIds,
  seededShuffle,
} from "./daily";

describe("dailyKey", () => {
  it("uses Toronto time, so 11pm Eastern is still the same day", () => {
    // 2026-03-02 03:30 UTC is 2026-03-01 22:30 in Toronto (EST, UTC-5).
    expect(dailyKey(new Date("2026-03-02T03:30:00Z"))).toBe("2026-03-01");
    expect(dailyKey(new Date("2026-03-02T05:30:00Z"))).toBe("2026-03-02");
  });

  it("handles daylight saving time", () => {
    // 2026-07-02 03:30 UTC is 2026-07-01 23:30 in Toronto (EDT, UTC-4).
    expect(dailyKey(new Date("2026-07-02T03:30:00Z"))).toBe("2026-07-01");
    expect(dailyKey(new Date("2026-07-02T04:30:00Z"))).toBe("2026-07-02");
  });
});

describe("isDailyKey / dayNumber", () => {
  it("validates keys", () => {
    expect(isDailyKey("2026-12-22")).toBe(true);
    expect(isDailyKey("2026-02-30")).toBe(false);
    expect(isDailyKey("2026-1-01")).toBe(false);
    expect(isDailyKey("yesterday")).toBe(false);
  });

  it("counts consecutive days", () => {
    expect(dayNumber("1970-01-01")).toBe(0);
    expect(dayNumber("2026-03-01") - dayNumber("2026-02-28")).toBe(1);
    expect(dayNumber("2028-03-01") - dayNumber("2028-02-28")).toBe(2); // leap year
    expect(gameDayNumber(GAME_EPOCH)).toBe(1);
    expect(gameDayNumber("2027-01-01")).toBe(gameDayNumber("2026-12-31") + 1);
  });
});

describe("pickDailyPromptIds", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"];

  it("is deterministic", () => {
    expect(pickDailyPromptIds(ids, "2026-12-22", 3)).toEqual(
      pickDailyPromptIds(ids, "2026-12-22", 3),
    );
  });

  it("does not depend on input order", () => {
    expect(pickDailyPromptIds([...ids].reverse(), "2026-12-22", 3)).toEqual(
      pickDailyPromptIds(ids, "2026-12-22", 3),
    );
  });

  it("returns distinct prompts within a day", () => {
    const picked = pickDailyPromptIds(ids, "2026-12-22", 5);
    expect(new Set(picked).size).toBe(5);
  });

  it("does not repeat a prompt on consecutive days while unused ones remain", () => {
    const day1 = pickDailyPromptIds(ids, "2026-12-22", 5);
    const day2 = pickDailyPromptIds(ids, "2026-12-23", 5);
    expect(day1.filter((id) => day2.includes(id))).toEqual([]);
  });

  it("caps the count at the number of prompts", () => {
    expect(pickDailyPromptIds(["a", "b"], "2026-12-22", 5).sort()).toEqual(["a", "b"]);
    expect(pickDailyPromptIds([], "2026-12-22", 5)).toEqual([]);
  });
});

describe("seededShuffle", () => {
  it("is a permutation", () => {
    const items = [1, 2, 3, 4, 5, 6];
    expect(seededShuffle(items, 42).sort()).toEqual(items);
  });
});

describe("secondsUntilNextDay", () => {
  it("counts down to midnight in Toronto", () => {
    // 23:59:30 EST on 2026-12-22 is 04:59:30 UTC on 2026-12-23.
    expect(secondsUntilNextDay(new Date("2026-12-23T04:59:30Z"))).toBe(30);
    // Just after midnight there is (almost) a whole day left.
    expect(secondsUntilNextDay(new Date("2026-12-23T05:00:01Z"))).toBe(86_399);
  });
});
