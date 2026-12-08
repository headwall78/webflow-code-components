// Realistic fake API responses, shared by the unit tests, the preview page and
// the Playwright check. Everything is built relative to `now`, so the
// components always see a fresh forecast and a full night of readings.

import type { SynopticResponse } from "../src/components/OvernightReport/overnight";

const HOUR = 3_600_000;
const QUARTER = 15 * 60_000;

const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "+00:00");

/** NWS /gridpoints/{grid}/forecast/hourly */
export function nwsHourly(now = Date.now(), hours = 48) {
  const first = Math.floor(now / HOUR) * HOUR;
  return {
    properties: {
      updateTime: iso(first - HOUR),
      periods: Array.from({ length: hours }, (_, i) => {
        const t = first + i * HOUR;
        const hourUtc = new Date(t).getUTCHours();
        const isDaytime = hourUtc >= 15 || hourUtc < 1; // roughly 7am–5pm Pacific
        return {
          startTime: iso(t),
          temperature: 22 + Math.round(8 * Math.sin(i / 4)),
          shortForecast: i % 6 < 3 ? "Snow Showers" : "Mostly Cloudy",
          isDaytime,
          probabilityOfPrecipitation: { value: i % 6 < 3 ? 70 : 20 },
        };
      }),
    },
  };
}

/** NWS /gridpoints/{grid} (raw grid data). Wind in km/h, snow in mm, levels in m. */
export function nwsGrid(now = Date.now(), hours = 48) {
  const first = Math.floor(now / HOUR) * HOUR;
  const hourly = (value: (i: number) => number) => ({
    uom: "wmoUnit:km_h-1",
    values: Array.from({ length: hours }, (_, i) => ({ validTime: `${iso(first + i * HOUR)}/PT1H`, value: value(i) })),
  });
  const sixHourly = (value: (i: number) => number) => ({
    uom: "wmoUnit:mm",
    values: Array.from({ length: hours / 6 }, (_, i) => ({ validTime: `${iso(first + i * 6 * HOUR)}/PT6H`, value: value(i) })),
  });
  return {
    properties: {
      windSpeed: hourly((i) => 15 + (i % 8) * 3),
      windGust: hourly((i) => 30 + (i % 8) * 5),
      windDirection: hourly((i) => (i < 10 ? 90 : 230)), // east wind for the first hours
      snowfallAmount: sixHourly((i) => (i % 2 ? 0 : 50)),
      snowLevel: hourly(() => 1800),
    },
  };
}

const STATION_IDS = ["OVBOW", "SQWC1", "RHBAM", "SUMAM", "SIBSV", "SCTAM"];

/** Synoptic /v2/stations/timeseries for every station, 50 hours of 15-minute readings. */
export function synoptic(now = Date.now()): SynopticResponse {
  const end = Math.floor(now / QUARTER) * QUARTER;
  const count = 50 * 4;
  const times = Array.from({ length: count }, (_, i) => end - (count - 1 - i) * QUARTER);
  return {
    SUMMARY: { RESPONSE_CODE: 1, RESPONSE_MESSAGE: "OK" },
    STATION: STATION_IDS.map((STID, s) => ({
      STID,
      OBSERVATIONS: {
        date_time: times.map(iso),
        air_temp_set_1: times.map((_, i) => 26 + s + 6 * Math.sin(i / 16)),
        snow_depth_set_1: times.map((_, i) => 40 + Math.floor(i / 20)),
        precip_accum_fifteen_minute_set_1: times.map((_, i) => (i % 3 === 0 ? 0.01 : 0)),
        wind_speed_set_1: times.map((_, i) => 10 + (i % 10)),
        wind_gust_set_1: times.map((_, i) => 20 + (i % 15)),
        wind_direction_set_1: times.map((_, i) => 200 + (i % 40)),
      },
    })),
  };
}

/**
 * A fetch replacement that answers the NWS and Synoptic URLs with the fixtures
 * above and fails anything else, so tests never touch the real network.
 */
export function fakeFetch(now = Date.now()): typeof fetch {
  return async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    if (url.includes("api.weather.gov") && url.endsWith("/forecast/hourly")) return json(nwsHourly(now));
    if (url.includes("api.weather.gov/gridpoints/")) return json(nwsGrid(now));
    if (url.includes("api.synopticdata.com")) return json(synoptic(now));
    throw new Error(`Unexpected request in test: ${url}`);
  };
}
