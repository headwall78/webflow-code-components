import { describe, expect, it } from "vitest";
import { cardinal, clockLabel, hourLabel, shortTime, toWall } from "./time";

describe("toWall", () => {
  it("converts to Pacific Standard Time in winter (UTC−8)", () => {
    expect(toWall(Date.parse("2026-12-01T20:00:00Z"))).toBe(Date.UTC(2026, 11, 1, 12, 0));
  });

  it("converts to Pacific Daylight Time in summer (UTC−7)", () => {
    expect(toWall(Date.parse("2026-07-01T20:00:00Z"))).toBe(Date.UTC(2026, 6, 1, 13, 0));
  });

  it("rolls back to the previous Pacific day late in the UTC evening", () => {
    expect(toWall(Date.parse("2026-12-02T03:30:00Z"))).toBe(Date.UTC(2026, 11, 1, 19, 30));
  });
});

describe("labels", () => {
  it("formats hours compactly", () => {
    expect(hourLabel(Date.UTC(2026, 0, 1, 0))).toBe("12a");
    expect(hourLabel(Date.UTC(2026, 0, 1, 12))).toBe("12p");
    expect(hourLabel(Date.UTC(2026, 0, 1, 13))).toBe("1p");
  });

  it("formats clock and short times with padded minutes", () => {
    expect(clockLabel(Date.UTC(2026, 0, 1, 16, 5))).toBe("4:05 PM");
    expect(shortTime(Date.UTC(2026, 0, 1, 4, 15))).toBe("4:15a");
  });
});

describe("cardinal", () => {
  it.each([
    [0, "N"],
    [90, "E"],
    [225, "SW"],
    [359, "N"],
    [-90, "W"],
    [720 + 45, "NE"],
  ])("%i° is %s", (deg, name) => {
    expect(cardinal(deg)).toBe(name);
  });
});
