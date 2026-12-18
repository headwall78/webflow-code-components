import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeFetch } from "../../../test/fixtures";
import {
  type Point,
  STATIONS,
  awdbUrl,
  directionIsUsable,
  fetchStations,
  hoursAtOrBelow,
  lastLiftClose,
  nwsObservationsUrl,
  overnightWindow,
  parseAwdb,
  parseNwsObservations,
  precipBetween,
  snowfallBetween,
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
  // Hourly readings of the gauge's running total, like the Gold Coast SNOTEL.
  const gauge = (value: (i: number) => number): Point[] =>
    Array.from({ length: 13 }, (_, i) => ({ t: at(2, i), v: value(i) }));

  it("is the rise in the running total, smoothed at each end, to a tenth of an inch", () => {
    // Medians: 11.05 at the start (readings at 0:00 and 1:00), 12.15 at the end (11:00 and 12:00).
    expect(precipBetween(gauge((i) => 11 + i / 10), at(2, 0), at(2, 12))).toBe(1.1);
  });

  it("doesn't count the gauge wobbling up and down as precipitation", () => {
    expect(precipBetween(gauge((i) => (i % 2 ? 11.5 : 11.6)), at(2, 0), at(2, 12))).toBe(0);
  });

  it("treats a change of 0.1″ or less as drift, not precipitation", () => {
    // Real Gold Coast pattern from a dry week (18 Dec 2026): the total sits at
    // 11.5 for hours, then 11.6 for a few, which once showed as "0.1″ water".
    expect(precipBetween(gauge((i) => (i < 11 ? 11.5 : i === 11 ? 11.6 : 11.5)), at(2, 0), at(2, 12))).toBe(0);
    expect(precipBetween(gauge((i) => (i < 10 ? 11.5 : 11.6)), at(2, 0), at(2, 12))).toBe(0);
  });

  it("is never negative, e.g. when the gauge is emptied", () => {
    expect(precipBetween(gauge((i) => (i < 6 ? 30 : 0)), at(2, 0), at(2, 12))).toBe(0);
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

describe("parseNwsObservations", () => {
  const reading = (timestamp: string, extra: Record<string, unknown>) => ({ properties: { timestamp, ...extra } });
  const v = (unitCode: string, value: number | null, qualityControl = "V") => ({ unitCode, value, qualityControl });

  it("converts °C to °F and km/h to mph, in Pacific wall-clock time", () => {
    const series = parseNwsObservations({
      features: [
        reading("2026-12-18T15:00:00+00:00", {
          temperature: v("wmoUnit:degC", 0),
          windSpeed: v("wmoUnit:km_h-1", 16.09344),
          windGust: v("wmoUnit:km_h-1", 32.18688),
          windDirection: v("wmoUnit:degree_(angle)", 225),
        }),
      ],
    });
    const t = at(18, 7); // 15:00 UTC is 7am Pacific in December
    expect(series.temp).toEqual([{ t, v: 32 }]);
    expect(series.speed[0].v).toBeCloseTo(10);
    expect(series.gust[0].v).toBeCloseTo(20);
    expect(series.dir).toEqual([{ t, v: 225 }]);
    expect(series.depth).toEqual([]);
    expect(series.precip).toEqual([]);
  });

  it("drops empty readings, readings that failed quality control and unknown units", () => {
    const series = parseNwsObservations({
      features: [
        reading("2026-12-18T15:00:00+00:00", { temperature: v("wmoUnit:degC", null) }),
        reading("2026-12-18T15:15:00+00:00", { temperature: v("wmoUnit:degC", 99, "X") }),
        reading("2026-12-18T15:30:00+00:00", { temperature: v("wmoUnit:K", 270) }),
        reading("2026-12-18T15:45:00+00:00", { temperature: v("wmoUnit:degC", -5) }),
      ],
    });
    expect(series.temp).toEqual([{ t: at(18, 7, 45), v: 23 }]);
  });
});

describe("parseAwdb", () => {
  const response = (date: string) => [
    {
      stationTriplet: "784:CA:SNTL",
      data: [
        { stationElement: { elementCode: "SNWD" }, values: [{ date, value: 28 }, { date, value: null }] },
        { stationElement: { elementCode: "PREC" }, values: [{ date, value: 11.6 }] },
      ],
    },
  ];

  it("reads snow depth and the precipitation gauge", () => {
    const series = parseAwdb(response("2026-12-18 07:00"));
    expect(series.depth).toEqual([{ t: at(18, 7), v: 28 }]);
    expect(series.precip).toEqual([{ t: at(18, 7), v: 11.6 }]);
  });

  it("treats times as Pacific Standard Time all year, so summer readings shift an hour", () => {
    expect(parseAwdb(response("2026-07-01 07:00")).depth[0].t).toBe(Date.UTC(2026, 6, 1, 8));
  });
});

describe("URLs", () => {
  const now = Date.UTC(2026, 11, 18, 21, 30, 15, 123);

  it("asks NWS for 50 hours of one station's observations", () => {
    const url = new URL(nwsObservationsUrl("SIBSV", now));
    expect(url.pathname).toBe("/stations/SIBSV/observations");
    expect(url.searchParams.get("start")).toBe("2026-12-16T19:30:15Z");
  });

  it("asks AWDB for Gold Coast hourly snow depth and precipitation in Pacific Standard Time", () => {
    const url = new URL(awdbUrl(now));
    expect(url.searchParams.get("stationTriplets")).toBe("784:CA:SNTL");
    expect(url.searchParams.get("elements")).toBe("SNWD,PREC");
    expect(url.searchParams.get("duration")).toBe("HOURLY");
    expect(url.searchParams.get("beginDate")).toBe("2026-12-16 11:30");
  });
});

describe("fetchStations", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ids = Object.values(STATIONS).map((s) => s.id).sort();

  it("loads every station", async () => {
    vi.stubGlobal("fetch", vi.fn(fakeFetch()));
    const data = await fetchStations();
    expect(Object.keys(data).sort()).toEqual(ids);
    expect(data.SQWC1.depth.length).toBeGreaterThan(0);
    expect(data.SIBSV.temp.length).toBeGreaterThan(0);
  });

  it("still returns the other stations when one fails", async () => {
    const real = fakeFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => (input.includes("/SIBSV/") ? new Response("", { status: 500 }) : real(input))),
    );
    const data = await fetchStations();
    expect(data.SIBSV).toBeUndefined();
    expect(data.OVBOW.temp.length).toBeGreaterThan(0);
  });

  it("fails when every station fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await expect(fetchStations()).rejects.toThrow();
  });
});
