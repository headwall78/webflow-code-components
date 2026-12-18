// Realistic fake API responses, shared by the unit tests, the preview page and
// the Playwright check. Everything is built relative to `now`, so the
// components always see a fresh forecast and a full night of readings.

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

const NWS_STATION_IDS = ["SIBSV", "SCTAM", "OVBOW", "RHBAM", "SUMAM"];
const nwsValue = (unitCode: string, value: number | null) => ({ unitCode, value, qualityControl: "V" });

/**
 * NWS /stations/{id}/observations: 50 hours of 15-minute readings, newest
 * first like the real API, in the API's own units (°C, km/h).
 */
export function nwsObservations(stationId: string, now = Date.now()) {
  const s = Math.max(0, NWS_STATION_IDS.indexOf(stationId));
  const end = Math.floor(now / QUARTER) * QUARTER;
  const count = 50 * 4;
  return {
    features: Array.from({ length: count }, (_, k) => {
      const i = count - 1 - k;
      const fahrenheit = 26 + s + 6 * Math.sin(i / 16);
      return {
        properties: {
          timestamp: iso(end - k * QUARTER),
          temperature: nwsValue("wmoUnit:degC", ((fahrenheit - 32) * 5) / 9),
          windSpeed: nwsValue("wmoUnit:km_h-1", (10 + (i % 10)) * 1.609344),
          windGust: nwsValue("wmoUnit:km_h-1", (20 + (i % 15)) * 1.609344),
          windDirection: nwsValue("wmoUnit:degree_(angle)", 200 + (i % 40)),
        },
      };
    }),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** AWDB dates are Pacific Standard Time (UTC−8) all year, without an offset. */
export function pstString(ms: number): string {
  const d = new Date(ms - 8 * HOUR);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** USDA AWDB hourly snow depth and precipitation for the Gold Coast SNOTEL, 50 hours. */
export function awdb(now = Date.now()) {
  const end = Math.floor(now / HOUR) * HOUR;
  const count = 50;
  const times = Array.from({ length: count }, (_, i) => end - (count - 1 - i) * HOUR);
  const element = (elementCode: string, value: (i: number) => number) => ({
    stationElement: { elementCode, storedUnitCode: "in" },
    values: times.map((t, i) => ({ date: pstString(t), value: value(i) })),
  });
  return [
    {
      stationTriplet: "784:CA:SNTL",
      data: [
        element("SNWD", (i) => 40 + Math.floor(i / 5)),
        element("PREC", (i) => Math.round((11.6 + i * 0.02) * 10) / 10),
      ],
    },
  ];
}

/**
 * A fetch replacement that answers the NWS and USDA URLs with the fixtures
 * above and fails anything else, so tests never touch the real network.
 */
export function fakeFetch(now = Date.now()): typeof fetch {
  return async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    if (url.includes("api.weather.gov") && url.endsWith("/forecast/hourly")) return json(nwsHourly(now));
    if (url.includes("api.weather.gov/gridpoints/")) return json(nwsGrid(now));
    const station = /api\.weather\.gov\/stations\/([^/]+)\/observations/.exec(url);
    if (station) return json(nwsObservations(station[1], now));
    if (url.includes("wcc.sc.egov.usda.gov/awdbRestApi/")) return json(awdb(now));
    throw new Error(`Unexpected request in test: ${url}`);
  };
}
