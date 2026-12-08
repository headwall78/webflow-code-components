import { describe, expect, it, vi } from "vitest";
import { fakeFetch } from "../../../test/fixtures";
import {
  type Hour,
  durationHours,
  eastWind,
  expand,
  feet,
  fetchForecast,
  inches,
  skiDay,
  summarize,
} from "./forecast";

const HOUR = 3_600_000;

function hour(overrides: Partial<Hour> & { t: number }): Hour {
  return {
    temp: 25,
    summary: "Snow",
    isDaytime: true,
    precipChance: 0,
    windMph: null,
    gustMph: null,
    windDeg: null,
    snowIn: null,
    snowLevelFt: null,
    ...overrides,
  };
}

describe("durationHours", () => {
  it.each([
    ["PT1H", 1],
    ["PT6H", 6],
    ["P1D", 24],
    ["P1DT3H", 27],
    ["PT30M", 0.5],
    ["nonsense", 1],
  ])("%s is %d hours", (iso, h) => {
    expect(durationHours(iso)).toBe(h);
  });
});

describe("expand", () => {
  const start = "2026-12-01T00:00:00+00:00";
  const t0 = Date.parse(start);

  it("repeats a value across every hour of its interval", () => {
    const map = expand({ uom: "", values: [{ validTime: `${start}/PT3H`, value: 20 }] }, (v) => v);
    expect([...map.entries()]).toEqual([
      [t0, 20],
      [t0 + HOUR, 20],
      [t0 + 2 * HOUR, 20],
    ]);
  });

  it("spreads interval totals evenly when asked (e.g. 6-hour snowfall)", () => {
    const map = expand({ uom: "", values: [{ validTime: `${start}/PT6H`, value: 60 }] }, (v) => v, true);
    expect(map.size).toBe(6);
    expect(map.get(t0 + 5 * HOUR)).toBe(10);
  });

  it("skips missing values and missing series", () => {
    expect(expand({ uom: "", values: [{ validTime: `${start}/PT1H`, value: null }] }, (v) => v).size).toBe(0);
    expect(expand(undefined, (v) => v).size).toBe(0);
  });
});

describe("skiDay", () => {
  const day = Date.UTC(2026, 11, 1);
  const hours = Array.from({ length: 48 }, (_, i) => hour({ t: day + i * HOUR }));

  it("returns today's lift hours before they end", () => {
    const result = skiDay(hours, day + 7 * HOUR, 8, 16);
    expect(result).toHaveLength(8);
    expect(result[0].t).toBe(day + 8 * HOUR);
  });

  it("moves on to tomorrow once today's ski day is over", () => {
    const result = skiDay(hours, day + 17 * HOUR, 8, 16);
    expect(result[0].t).toBe(day + 32 * HOUR);
  });
});

describe("eastWind", () => {
  const t = Date.UTC(2026, 11, 1, 8);

  it("finds strong winds from the east and reports their range", () => {
    const result = eastWind(
      [
        hour({ t, windDeg: 90, windMph: 20, gustMph: 35 }),
        hour({ t: t + HOUR, windDeg: 70, windMph: 30, gustMph: 50 }),
        hour({ t: t + 2 * HOUR, windDeg: 230, windMph: 40, gustMph: 60 }),
      ],
      15,
    );
    expect(result).toEqual({
      from: t,
      to: t + 2 * HOUR,
      directions: ["E", "ENE"],
      minMph: 20,
      maxMph: 30,
      maxGustMph: 50,
    });
  });

  it("ignores west winds and winds below the threshold", () => {
    expect(eastWind([hour({ t, windDeg: 230, windMph: 40 }), hour({ t, windDeg: 90, windMph: 10 })], 15)).toBeNull();
  });
});

describe("summarize", () => {
  const t = Date.UTC(2026, 11, 1, 8);

  it("totals snow, finds the snow-level range and strongest gust", () => {
    const result = summarize(
      [
        hour({ t, snowIn: 0.5, snowLevelFt: 5000, gustMph: 31.6 }),
        hour({ t, snowIn: 1.5, snowLevelFt: 6000, gustMph: 20 }),
      ],
      6237,
    );
    expect(result).toMatchObject({ snowIn: 2, snowLevelLowFt: 5000, snowLevelHighFt: 6000, maxGustMph: 32, rainAtBase: false });
  });

  it("flags rain at the base when it's wet and the snow level is above the base", () => {
    expect(summarize([hour({ t, precipChance: 60, snowLevelFt: 7000 })], 6237).rainAtBase).toBe(true);
    expect(summarize([hour({ t, precipChance: 20, snowLevelFt: 7000 })], 6237).rainAtBase).toBe(false);
  });
});

describe("formatting", () => {
  it("rounds snow amounts honestly", () => {
    expect(inches(0)).toBe("0″");
    expect(inches(0.4)).toBe("<1″");
    expect(inches(2.6)).toBe("3″");
  });

  it("rounds snow levels to the nearest 100 ft", () => {
    expect(feet(6649)).toBe("6,600′");
  });
});

describe("fetchForecast", () => {
  it("combines the hourly forecast with raw wind and snow data", async () => {
    const fetchMock = vi.fn(fakeFetch());
    vi.stubGlobal("fetch", fetchMock);

    const forecast = await fetchForecast("Alpine");

    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("REV/27,93/forecast/hourly"), expect.anything());
    expect(forecast.hours).toHaveLength(48);
    const first = forecast.hours[0];
    expect(first.windMph).toBeCloseTo(15 * 0.621371);
    expect(first.windDeg).toBe(90);
    expect(first.snowIn).toBeCloseTo(50 / 25.4 / 6); // 50 mm over 6 hours
    expect(first.snowLevelFt).toBeCloseTo(1800 * 3.28084);
  });

  it("reports the HTTP status when the NWS fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await expect(fetchForecast("Olympic Valley")).rejects.toThrow("NWS returned 503");
  });
});
