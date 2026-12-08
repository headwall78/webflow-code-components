import { describe, expect, it } from "vitest";
import { synoptic } from "../../../test/fixtures";
import {
  type Point,
  STATIONS,
  directionIsUsable,
  hoursAtOrBelow,
  lastLiftClose,
  overnightWindow,
  parseSynoptic,
  precipBetween,
  snowfallBetween,
  synopticUrl,
} from "./overnight";

const HOUR = 3_600_000;
const at = (day: number, hour: number, minute = 0) => Date.UTC(2026, 11, day, hour, minute);

describe("overnightWindow (6pm → 8am)", () => {
  it("in the early morning, reports last night so far", () => {
    expect(overnightWindow(at(2, 3), 18, 8)).toEqual({
      start: at(1, 18),
      end: at(2, 3),
      axisEnd: at(2, 8),
      label: "Last night",
      inProgress: true,
    });
  });

  it("during the day, reports the whole of last night", () => {
    const win = overnightWindow(at(2, 10), 18, 8);
    expect(win).toMatchObject({ label: "Last night", end: at(2, 8), inProgress: false });
  });

  it("after the evening start, reports tonight so far", () => {
    expect(overnightWindow(at(2, 20), 18, 8)).toMatchObject({
      start: at(2, 18),
      end: at(2, 20),
      label: "Tonight so far",
      inProgress: true,
    });
  });
});

describe("lastLiftClose", () => {
  it("is today's close after 4pm and yesterday's before it", () => {
    expect(lastLiftClose(at(2, 17), 16)).toBe(at(2, 16));
    expect(lastLiftClose(at(2, 9), 16)).toBe(at(1, 16));
  });
});

describe("snowfallBetween", () => {
  // 15-minute readings like the real sensors, gaining 1″ an hour for 12 hours.
  const depth: Point[] = Array.from({ length: 49 }, (_, i) => ({ t: at(2, 0, i * 15), v: 40 + i / 4 }));

  it("measures the change in depth, rounded to whole inches", () => {
    // Each end is a median of nearby readings, so it's slightly under the full 12″.
    expect(snowfallBetween(depth, at(2, 0), at(2, 12))).toBe(11);
  });

  it("is never negative when snow settles", () => {
    const settling = depth.map((p) => ({ ...p, v: 60 - p.v }));
    expect(snowfallBetween(settling, at(2, 0), at(2, 12))).toBe(0);
  });

  it("is null when the sensor has no readings at one end", () => {
    expect(snowfallBetween(depth, at(1, 0), at(2, 12))).toBeNull();
  });

  it("ignores a single jittery reading thanks to the median", () => {
    const jittery = depth.map((p) => (p.t === at(2, 12) ? { ...p, v: 99 } : p));
    expect(snowfallBetween(jittery, at(2, 0), at(2, 12))).toBe(11);
  });
});

describe("precipBetween", () => {
  const precip: Point[] = [
    { t: at(2, 0), v: 0.05 },
    { t: at(2, 1), v: 0.1 },
    { t: at(2, 2), v: 0.2 },
  ];

  it("sums readings after `from` up to and including `to`", () => {
    expect(precipBetween(precip, at(2, 0), at(2, 2))).toBe(0.3);
  });

  it("returns null rather than 0 for a missing gauge", () => {
    expect(precipBetween([], at(2, 0), at(2, 2))).toBeNull();
  });
});

describe("hoursAtOrBelow", () => {
  const win = { start: at(1, 18), end: at(1, 21), axisEnd: at(2, 8), label: "", inProgress: true };

  it("counts each freezing reading until the next reading", () => {
    const temp = [
      { t: at(1, 18), v: 30 },
      { t: at(1, 19), v: 32 },
      { t: at(1, 20), v: 35 },
    ];
    expect(hoursAtOrBelow(temp, win, 32)).toBe(2);
  });

  it("caps a reading at one hour so data gaps don't count as frozen", () => {
    expect(hoursAtOrBelow([{ t: at(1, 18), v: 20 }], win, 32)).toBe(1);
  });
});

describe("directionIsUsable", () => {
  it("rejects a vane stuck at 0° for many readings", () => {
    expect(directionIsUsable(Array.from({ length: 20 }, (_, i) => ({ t: i * HOUR, v: 0 })))).toBe(false);
  });

  it("accepts real directions and too-short series", () => {
    expect(directionIsUsable([{ t: 0, v: 0 }])).toBe(true);
    expect(directionIsUsable(Array.from({ length: 20 }, (_, i) => ({ t: i * HOUR, v: i ? 240 : 0 })))).toBe(true);
  });
});

describe("parseSynoptic", () => {
  it("turns each station's columns into time series", () => {
    const parsed = parseSynoptic(synoptic());
    expect(Object.keys(parsed).sort()).toEqual(Object.values(STATIONS).map((s) => s.id).sort());
    expect(parsed.OVBOW.temp).toHaveLength(200);
    expect(parsed.OVBOW.depth[0]).toMatchObject({ v: 40 });
  });

  it("drops non-numeric readings", () => {
    const json = synoptic();
    json.STATION![0].OBSERVATIONS.air_temp_set_1[0] = null;
    expect(parseSynoptic(json)[json.STATION![0].STID].temp).toHaveLength(199);
  });
});

describe("synopticUrl", () => {
  it("asks for every station with the token", () => {
    const url = new URL(synopticUrl("abc123"));
    expect(url.searchParams.get("token")).toBe("abc123");
    expect(url.searchParams.get("stid")!.split(",")).toHaveLength(Object.keys(STATIONS).length);
  });
});
