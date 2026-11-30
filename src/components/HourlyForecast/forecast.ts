// NWS forecast data for the HourlyForecast component, kept free of React.

import { cardinal, toWall } from "../../lib/time";

export const SIDES = {
  "Olympic Valley": { grid: "STO/89,87", baseFt: 6237 },
  Alpine: { grid: "REV/27,93", baseFt: 6950 },
} as const;

export type Side = keyof typeof SIDES;

const HOUR = 3_600_000;

export interface Hour {
  /** Pacific wall-clock start of the hour. */
  t: number;
  temp: number;
  summary: string;
  isDaytime: boolean;
  precipChance: number | null;
  windMph: number | null;
  gustMph: number | null;
  windDeg: number | null;
  /** Snowfall within this hour, in inches (NWS 3–6 h totals spread evenly). */
  snowIn: number | null;
  snowLevelFt: number | null;
}

export interface Forecast {
  hours: Hour[];
  /** Pacific wall-clock time the NWS last updated the forecast. */
  updated: number;
}

// ---------------------------------------------------------------- fetching

type HourlyPeriod = {
  startTime: string;
  temperature: number;
  shortForecast: string;
  isDaytime: boolean;
  probabilityOfPrecipitation: { value: number | null };
};

type RawSeries = { uom: string; values: { validTime: string; value: number | null }[] };

type RawGrid = Record<string, RawSeries | unknown> & {
  windSpeed: RawSeries;
  windGust: RawSeries;
  windDirection: RawSeries;
  snowfallAmount: RawSeries;
  snowLevel: RawSeries;
};

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, headers: { Accept: "application/geo+json" } });
  if (!res.ok) throw new Error(`NWS returned ${res.status}`);
  return (await res.json()) as T;
}

export async function fetchForecast(side: Side, signal?: AbortSignal): Promise<Forecast> {
  const base = `https://api.weather.gov/gridpoints/${SIDES[side].grid}`;
  const [hourly, raw] = await Promise.all([
    getJson<{ properties: { updateTime: string; periods: HourlyPeriod[] } }>(`${base}/forecast/hourly`, signal),
    getJson<{ properties: RawGrid }>(base, signal),
  ]);
  return combine(hourly.properties.periods, raw.properties, Date.parse(hourly.properties.updateTime));
}

// ---------------------------------------------------------------- raw grid parsing

/** Parses ISO-8601 durations like "PT6H", "P1D" or "P1DT3H" into hours. */
export function durationHours(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(iso);
  if (!m) return 1;
  return (+(m[1] ?? 0)) * 24 + (+(m[2] ?? 0)) + (+(m[3] ?? 0)) / 60 || 1;
}

/**
 * Expands a raw NWS series ("2026-11-30T15:00:00+00:00/PT6H" → value) into a
 * map of real-time hour start → value. With `spread`, interval totals (e.g.
 * 6-hour snowfall) are divided evenly across the hours.
 */
export function expand(series: RawSeries | undefined, convert: (v: number) => number, spread = false): Map<number, number> {
  const out = new Map<number, number>();
  for (const { validTime, value } of series?.values ?? []) {
    if (value === null) continue;
    const [start, duration] = validTime.split("/");
    const hours = Math.max(1, Math.round(durationHours(duration)));
    const v = convert(value) / (spread ? hours : 1);
    const t0 = Date.parse(start);
    for (let i = 0; i < hours; i++) out.set(t0 + i * HOUR, v);
  }
  return out;
}

const kmhToMph = (v: number) => v * 0.621371;
const mmToIn = (v: number) => v / 25.4;
const mToFt = (v: number) => v * 3.28084;

export function combine(periods: HourlyPeriod[], raw: RawGrid, updatedMs: number): Forecast {
  const wind = expand(raw.windSpeed, kmhToMph);
  const gust = expand(raw.windGust, kmhToMph);
  const dir = expand(raw.windDirection, (v) => v);
  const snow = expand(raw.snowfallAmount, mmToIn, true);
  const level = expand(raw.snowLevel, mToFt);

  const hours = periods.map((p): Hour => {
    const real = Date.parse(p.startTime);
    return {
      t: toWall(real),
      temp: p.temperature,
      summary: p.shortForecast,
      isDaytime: p.isDaytime,
      precipChance: p.probabilityOfPrecipitation?.value ?? null,
      windMph: wind.get(real) ?? null,
      gustMph: gust.get(real) ?? null,
      windDeg: dir.get(real) ?? null,
      snowIn: snow.get(real) ?? null,
      snowLevelFt: level.get(real) ?? null,
    };
  });
  return { hours, updated: toWall(updatedMs) };
}

// ---------------------------------------------------------------- summaries

/** The forecast hours of today's ski day; tomorrow's once today's has ended. */
export function skiDay(hours: Hour[], nowWall: number, startHour: number, endHour: number): Hour[] {
  const d = new Date(nowWall);
  let start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), startHour);
  let end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), endHour);
  if (nowWall >= end) {
    start += 24 * HOUR;
    end += 24 * HOUR;
  }
  return hours.filter((h) => h.t >= start && h.t < end);
}

export interface EastWind {
  from: number;
  to: number;
  directions: string[];
  minMph: number;
  maxMph: number;
  maxGustMph: number | null;
}

/**
 * Hours with wind from the eastern quadrant at or above the threshold.
 * Direction is where the wind comes FROM, so 90° is an east wind.
 */
export function eastWind(hours: Hour[], minMph: number, fromDeg = 45, toDeg = 135): EastWind | null {
  const hits = hours.filter(
    (h) => h.windDeg !== null && h.windMph !== null && h.windDeg >= fromDeg && h.windDeg <= toDeg && h.windMph >= minMph,
  );
  if (!hits.length) return null;
  const speeds = hits.map((h) => h.windMph as number);
  const gusts = hits.flatMap((h) => (h.gustMph === null ? [] : [h.gustMph]));
  return {
    from: hits[0].t,
    to: hits[hits.length - 1].t + HOUR,
    directions: [...new Set(hits.map((h) => cardinal(h.windDeg as number)))],
    minMph: Math.round(Math.min(...speeds)),
    maxMph: Math.round(Math.max(...speeds)),
    maxGustMph: gusts.length ? Math.round(Math.max(...gusts)) : null,
  };
}

export interface DaySummary {
  snowIn: number;
  snowLevelLowFt: number | null;
  snowLevelHighFt: number | null;
  maxGustMph: number | null;
  /** Precipitation likely while the snow level sits above the base. */
  rainAtBase: boolean;
}

export function summarize(hours: Hour[], baseFt: number, wetChance = 40): DaySummary {
  const levels = hours.flatMap((h) => (h.snowLevelFt === null ? [] : [h.snowLevelFt]));
  const gusts = hours.flatMap((h) => (h.gustMph === null ? [] : [h.gustMph]));
  return {
    snowIn: hours.reduce((sum, h) => sum + (h.snowIn ?? 0), 0),
    snowLevelLowFt: levels.length ? Math.min(...levels) : null,
    snowLevelHighFt: levels.length ? Math.max(...levels) : null,
    maxGustMph: gusts.length ? Math.round(Math.max(...gusts)) : null,
    rainAtBase: hours.some(
      (h) => (h.precipChance ?? 0) >= wetChance && h.snowLevelFt !== null && h.snowLevelFt > baseFt,
    ),
  };
}

/** Snow amount as a readable range-free string: "<1″", "2″". */
export function inches(v: number): string {
  if (v < 0.05) return "0″";
  if (v < 1) return "<1″";
  return `${Math.round(v)}″`;
}

/** Round snow level to the nearest 100 ft: "6,600′". */
export function feet(v: number): string {
  return `${(Math.round(v / 100) * 100).toLocaleString("en-US")}′`;
}

