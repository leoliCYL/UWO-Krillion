import { describe, expect, it } from "vitest";
import { parseZipfTable, tiersFromZipf } from "./wordfreq";

describe("parseZipfTable", () => {
  it("parses rows, normalizing terms and skipping comments", () => {
    const table = parseZipfTable("# header\nPsychology\t4.51\n\nComputer Science\t3.9\n");
    expect(table.get("psychology")).toBe(4.51);
    expect(table.get("computer science")).toBe(3.9);
    expect(table.size).toBe(2);
  });

  it("rejects malformed rows", () => {
    expect(() => parseZipfTable("psychology")).toThrow(/line 1/);
    expect(() => parseZipfTable("psychology\tabc")).toThrow(/line 1/);
  });
});

describe("tiersFromZipf", () => {
  it("returns null when a term is missing", () => {
    expect(tiersFromZipf(["a", "b"], parseZipfTable("a\t3"))).toBeNull();
  });

  it("buckets by familiarity rank", () => {
    const terms = Array.from({ length: 20 }, (_, i) => `t${i}`);
    const table = parseZipfTable(
      terms.map((t, i) => `${t}\t${(7 - i * 0.25).toFixed(2)}`).join("\n"),
    );
    const tiers = tiersFromZipf(terms, table)!;
    expect(tiers.filter((t) => t === "herd")).toHaveLength(2); // top 10%
    expect(tiers.filter((t) => t === "trotter")).toHaveLength(4);
    expect(tiers.filter((t) => t === "canter")).toHaveLength(6);
    expect(tiers.filter((t) => t === "galloper")).toHaveLength(5);
    expect(tiers.filter((t) => t === "darkhorse")).toHaveLength(3);
    expect(tiers[0]).toBe("herd");
    expect(tiers[19]).toBe("darkhorse");
  });
});
