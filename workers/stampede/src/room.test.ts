import {
  buildMatcher,
  ROUND_SECONDS,
  STAMPEDE_REVEAL_SECONDS,
  STAMPEDE_UNIQUE_BONUS,
  type AnswerSet,
} from "@darkhorse/core";
import { describe, expect, it } from "vitest";
import {
  advance,
  createRoom,
  joinRoom,
  leaveRoom,
  roomView,
  startGame,
  submitAnswer,
} from "./room";

const set: AnswerSet = {
  id: "res",
  prompt: "Name a residence",
  category: "Residence",
  answers: [
    { id: "saugeen", display: "Saugeen-Maitland Hall", aliases: ["Saugeen"], tier: "herd" },
    { id: "delaware", display: "Delaware Hall", aliases: [], tier: "herd" },
    { id: "perth", display: "Perth Hall", aliases: [], tier: "canter" },
    { id: "alumni", display: "Alumni House", aliases: [], tier: "galloper" },
  ],
};
const set2: AnswerSet = { ...set, id: "res2" };
const sets = new Map([
  [set.id, set],
  [set2.id, set2],
]);
const matcher = buildMatcher(set);
const T0 = 1_000_000;

function lobby() {
  const room = createRoom("ABCDE", T0);
  joinRoom(room, "a", "Alice", T0);
  joinRoom(room, "b", "  Bob   the   Builder  ", T0 + 1);
  return room;
}

describe("joining", () => {
  it("makes the first player host and cleans names", () => {
    const room = lobby();
    expect(room.hostId).toBe("a");
    expect(room.players.b!.name).toBe("Bob the Builder");
  });

  it("rejoins as the same player and limits room size", () => {
    const room = lobby();
    joinRoom(room, "a", "Alice 2", T0 + 5);
    expect(Object.keys(room.players)).toHaveLength(2);
    expect(room.players.a!.name).toBe("Alice 2");
    for (let i = 0; i < 10; i++) joinRoom(room, `p${i}`, "x", T0);
    expect(joinRoom(room, "late", "Late", T0)).toEqual({ ok: false, error: "This room is full." });
  });

  it("hands the host role on when the host leaves", () => {
    const room = lobby();
    leaveRoom(room, "a", T0 + 10);
    expect(room.hostId).toBe("b");
    expect(room.players.a).toBeUndefined(); // removed entirely in the lobby
  });
});

describe("a game", () => {
  it("only lets the host start", () => {
    const room = lobby();
    expect(startGame(room, "b", ["res", "res2"], T0, 1).ok).toBe(false);
    expect(startGame(room, "a", ["res", "res2"], T0, 1).ok).toBe(true);
    expect(room.phase).toBe("question");
    expect(room.promptIds.sort()).toEqual(["res", "res2"]);
    expect(room.phaseEndsAt).toBe(T0 + ROUND_SECONDS * 1000);
  });

  it("scores answers, gives a solo bonus, and ends early when everyone answers", () => {
    const room = lobby();
    startGame(room, "a", ["res"], T0, 1);
    expect(submitAnswer(room, "a", "Hogwarts", matcher, T0 + 1000).feedback).toBe("wrong");
    expect(submitAnswer(room, "a", "Perth Hall", matcher, T0 + 2000)).toMatchObject({
      feedback: "correct",
      result: { tier: "canter", points: 50 },
    });
    expect(room.phase).toBe("question"); // Bob hasn't answered
    submitAnswer(room, "b", "saugeen", matcher, T0 + 3000);
    expect(room.phase).toBe("reveal");
    expect(room.players.a!.score).toBe(50 + STAMPEDE_UNIQUE_BONUS);
    expect(room.players.b!.score).toBe(10 + STAMPEDE_UNIQUE_BONUS);
  });

  it("gives no solo bonus for a shared answer", () => {
    const room = lobby();
    startGame(room, "a", ["res"], T0, 1);
    submitAnswer(room, "a", "Perth Hall", matcher, T0 + 1);
    submitAnswer(room, "b", "perth", matcher, T0 + 2); // not an alias, and too far for typo tolerance
    expect(room.phase).toBe("question");
    submitAnswer(room, "b", "Perth Hal", matcher, T0 + 3);
    expect(room.players.a!.score).toBe(50);
    expect(room.players.b!.score).toBe(50);
  });

  it("ignores a second answer and late answers", () => {
    const room = lobby();
    startGame(room, "a", ["res"], T0, 1);
    submitAnswer(room, "a", "Delaware Hall", matcher, T0 + 1);
    expect(submitAnswer(room, "a", "Alumni House", matcher, T0 + 2).result?.tier).toBe("herd");
    expect(submitAnswer(room, "b", "Perth Hall", matcher, T0 + ROUND_SECONDS * 1000).feedback).toBe(
      "too_late",
    );
  });

  it("advances on timers through reveal, next round, and finish", () => {
    const room = lobby();
    startGame(room, "a", ["res", "res2"], T0, 1);
    const roundEnd = T0 + ROUND_SECONDS * 1000;
    expect(advance(room, roundEnd - 1)).toBe(false);
    advance(room, roundEnd);
    expect(room.phase).toBe("reveal");
    advance(room, roundEnd + STAMPEDE_REVEAL_SECONDS * 1000);
    expect(room).toMatchObject({ phase: "question", round: 1 });
    // Catch up several phases at once if an alarm fires late.
    advance(room, roundEnd + 10 * 60 * 1000);
    expect(room.phase).toBe("finished");
    expect(room.phaseEndsAt).toBeNull();
  });

  it("ends the round when the last unanswered player disconnects", () => {
    const room = lobby();
    startGame(room, "a", ["res"], T0, 1);
    submitAnswer(room, "a", "Delaware Hall", matcher, T0 + 1);
    leaveRoom(room, "b", T0 + 2);
    expect(room.phase).toBe("reveal");
    expect(room.players.b!.connected).toBe(false);
  });
});

describe("roomView", () => {
  it("hides other players' answers until the reveal", () => {
    const room = lobby();
    startGame(room, "a", ["res"], T0, 1);
    submitAnswer(room, "a", "Alumni House", matcher, T0 + 1);
    let view = roomView(room, sets, T0 + 1000);
    expect(view.players.find((p) => p.id === "a")).toMatchObject({ answered: true, result: null });
    expect(view.reveal).toBeNull();
    expect(view.endsInMs).toBe(ROUND_SECONDS * 1000 - 1000);
    expect(JSON.stringify(view)).not.toContain("Alumni House");

    submitAnswer(room, "b", "Delaware Hall", matcher, T0 + 2);
    view = roomView(room, sets, T0 + 3);
    expect(view.players.find((p) => p.id === "a")!.result).toMatchObject({
      display: "Alumni House",
    });
    expect(view.reveal).not.toBeNull();
  });
});
