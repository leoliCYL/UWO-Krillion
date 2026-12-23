import { describe, expect, it } from "vitest";
import { NAME_MAX, checkDisplayName } from "./names";

describe("checkDisplayName", () => {
  it("tidies whitespace and keeps ordinary names", () => {
    expect(checkDisplayName("  Saugeen   Sam ")).toEqual({ ok: true, name: "Saugeen Sam" });
    expect(checkDisplayName("Zoë O'Neil-Ng")).toEqual({ ok: true, name: "Zoë O'Neil-Ng" });
  });

  it("caps the length", () => {
    const result = checkDisplayName("x".repeat(50));
    expect(result.ok && result.name.length).toBe(NAME_MAX);
  });

  it.each(["", "a", "<script>", "hi😀"])("rejects %j", (name) => {
    expect(checkDisplayName(name).ok).toBe(false);
  });

  it("catches blocked words through spacing and leetspeak", () => {
    expect(checkDisplayName("sh 1 t head").ok).toBe(false);
  });

  it("over-blocks a few innocent names (accepted trade-off for a public board)", () => {
    expect(checkDisplayName("Dickens").ok).toBe(false);
    expect(checkDisplayName("Classic Mustang").ok).toBe(true);
  });
});
