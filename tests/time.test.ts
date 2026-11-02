import { describe, expect, it } from "vitest";
import { chartbeatFreshness, stationDate } from "@/lib/time";

describe("stationDate", () => {
  it("uses Boston's calendar day, not UTC", () => {
    expect(stationDate(new Date("2026-10-08T02:30:00Z"))).toBe("2026-10-07"); // 10:30pm EDT
    expect(stationDate(new Date("2026-10-08T04:30:00Z"))).toBe("2026-10-08");
  });
});

describe("chartbeatFreshness", () => {
  const now = new Date("2026-10-07T14:00:00Z");
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  it.each([
    [null, "no_data"],
    [ago(10), "fresh"],
    [ago(31), "stale"],
    [ago(121), "expired"],
  ] as const)("%s → %s", (at, expected) => {
    expect(chartbeatFreshness(at, now)).toBe(expected);
  });
});
