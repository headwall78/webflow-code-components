// Data logic for the OvernightReport component, kept free of React so it can
// be tested on its own against live station data.

import { toWall, hourLabel, shortTime, clockLabel, cardinal } from "../../lib/time";

export { toWall, hourLabel, shortTime, clockLabel, cardinal };

export const STATIONS = {
  ovBase: { id: "OVBOW", name: "Olympic Valley base", elevation: "6,237′" },
  ovUpper: { id: "SQWC1", name: "Gold Coast", elevation: "8,200′" },
  alpBase: { id: "RHBAM", name: "Alpine · Roundhouse base", elevation: "6,950′" },
  alpUpper: { id: "SUMAM", name: "Alpine · Ward Peak", elevation: "8,643′" },
  crest: { id: "SIBSV", name: "Sierra Crest (Siberia)", elevation: "8,700′" },
  scott: { id: "SCTAM", name: "Alpine · Scott Peak", elevation: "8,120′" },
} as const;

export type StationKey = keyof typeof STATIONS;

/** One reading. `t` is Pacific wall-clock time stored as a UTC timestamp (see toWall). */
export interface Point {
  t: number;
  v: number;
}

export interface StationSeries {
  temp: Point[];
  depth: Point[];
  /** Precipitation (water) in each 15-minute interval, inches. */
  precip: Point[];
  speed: Point[];
  gust: Point[];
  dir: Point[];
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// ---------------------------------------------------------------- time

export interface Window {
  start: number;
  /** Last moment with data: the night's end, or now if the night is still going. */
  end: number;
  /** Where the night ends on the chart axis, even while it's still in progress. */
  axisEnd: number;
  label: string;
  inProgress: boolean;
}

/**
 * The night to report on. Before the evening start hour, that's last night
 * (e.g. 6pm yesterday → 8am today, or → now if it's still early morning).
 * After the start hour, it's tonight so far.
 */
export function overnightWindow(nowWall: number, startHour: number, endHour: number): Window {
  const d = new Date(nowWall);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const todayStart = Date.UTC(y, m, day, startHour);
  const length = (((endHour - startHour) % 24) + 24) % 24 || 24;
  if (nowWall >= todayStart) {
    return {
      start: todayStart,
      end: nowWall,
      axisEnd: todayStart + length * HOUR,
      label: "Tonight so far",
      inProgress: true,
    };
  }
  const start = todayStart - DAY;
  const axisEnd = start + length * HOUR;
  return {
    start,
    end: Math.min(axisEnd, nowWall),
    axisEnd,
    label: "Last night",
    inProgress: nowWall < axisEnd,
  };
}

// ---------------------------------------------------------------- parsing

type SynopticStation = {
  STID: string;
  OBSERVATIONS: Record<string, (number | string | null)[]>;
};

export type SynopticResponse = {
  SUMMARY: { RESPONSE_CODE: number; RESPONSE_MESSAGE: string };
  STATION?: SynopticStation[];
};

function seriesFor(obs: SynopticStation["OBSERVATIONS"], variable: string, times: number[]): Point[] {
  // Synoptic names columns like "air_temp_set_1"; pick the first matching set.
  const key = Object.keys(obs).find((k) => k.startsWith(`${variable}_set_`));
  if (!key) return [];
  const out: Point[] = [];
  obs[key].forEach((v, i) => {
    if (typeof v === "number" && Number.isFinite(v)) out.push({ t: times[i], v });
  });
  return out;
}

export function parseSynoptic(json: SynopticResponse): Record<string, StationSeries> {
  const result: Record<string, StationSeries> = {};
  for (const s of json.STATION ?? []) {
    const times = (s.OBSERVATIONS.date_time as string[]).map((iso) => toWall(Date.parse(iso)));
    result[s.STID] = {
      temp: seriesFor(s.OBSERVATIONS, "air_temp", times),
      depth: seriesFor(s.OBSERVATIONS, "snow_depth", times),
      precip: seriesFor(s.OBSERVATIONS, "precip_accum_fifteen_minute", times),
      speed: seriesFor(s.OBSERVATIONS, "wind_speed", times),
      gust: seriesFor(s.OBSERVATIONS, "wind_gust", times),
      dir: seriesFor(s.OBSERVATIONS, "wind_direction", times),
    };
  }
  return result;
}

// ---------------------------------------------------------------- calculations

const within = (pts: Point[], from: number, to: number) => pts.filter((p) => p.t >= from && p.t <= to);

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Most recent lift closing time (e.g. 4pm) at or before now, in wall-clock time. */
export function lastLiftClose(nowWall: number, closeHour: number): number {
  const d = new Date(nowWall);
  const today = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), closeHour);
  return nowWall >= today ? today : today - DAY;
}

/**
 * New snow between two times = depth at the end minus depth at the start.
 * Snow-depth sensors jitter by about an inch, so each end uses the median of
 * the readings around it rather than a single reading, and the result is
 * rounded to whole inches (anything more precise would be false accuracy).
 * Returns null when the sensor has no readings at either end.
 *
 * Note: new snow settles, so over 24–48 hours of storm this reads lower than
 * a cleared snow board would.
 */
export function snowfallBetween(depth: Point[], from: number, to: number): number | null {
  const a = median(within(depth, from - HOUR, from + HOUR).map((p) => p.v));
  const b = median(within(depth, to - 1.5 * HOUR, to).map((p) => p.v));
  if (a === null || b === null) return null;
  return Math.max(0, Math.round(b - a));
}

export interface Snowfall {
  sinceClose: number | null;
  past24: number | null;
  past48: number | null;
  /** Current snow depth in whole inches, or null. */
  depth: number | null;
}

export function snowfall(depth: Point[], nowWall: number, liftCloseHour: number): Snowfall {
  const current = median(within(depth, nowWall - 1.5 * HOUR, nowWall).map((p) => p.v));
  return {
    sinceClose: snowfallBetween(depth, lastLiftClose(nowWall, liftCloseHour), nowWall),
    past24: snowfallBetween(depth, nowWall - DAY, nowWall),
    past48: snowfallBetween(depth, nowWall - 2 * DAY, nowWall),
    depth: current === null ? null : Math.round(current),
  };
}

export interface Precipitation {
  sinceClose: number | null;
  past24: number | null;
  past48: number | null;
}

/**
 * Total precipitation (melted water, inches) after `from` up to `to`, from
 * 15-minute accumulations. Returns null when the gauge has no readings at
 * all, so a missing gauge isn't shown as a dry night.
 */
export function precipBetween(precip: Point[], from: number, to: number): number | null {
  if (!precip.length) return null;
  const total = precip.filter((p) => p.t > from && p.t <= to).reduce((sum, p) => sum + p.v, 0);
  return Math.round(total * 100) / 100;
}

export function precipitation(precip: Point[], nowWall: number, liftCloseHour: number): Precipitation {
  return {
    sinceClose: precipBetween(precip, lastLiftClose(nowWall, liftCloseHour), nowWall),
    past24: precipBetween(precip, nowWall - DAY, nowWall),
    past48: precipBetween(precip, nowWall - 2 * DAY, nowWall),
  };
}

/** Readings inside the window, oldest first. */
export function pointsIn(pts: Point[], win: Window): Point[] {
  return within(pts, win.start, win.end).sort((a, b) => a.t - b.t);
}

/**
 * Hours at or below the threshold. Each reading counts for the time until the
 * next reading (capped at an hour, so a data gap isn't counted as frozen).
 */
export function hoursAtOrBelow(temp: Point[], win: Window, threshold: number): number {
  const pts = within(temp, win.start, win.end).sort((a, b) => a.t - b.t);
  let ms = 0;
  pts.forEach((p, i) => {
    const next = i + 1 < pts.length ? pts[i + 1].t : win.end;
    if (p.v <= threshold) ms += Math.min(next - p.t, HOUR);
  });
  return Math.round((ms / HOUR) * 4) / 4;
}

export function lowestPoint(temp: Point[], win: Window): Point | null {
  const pts = within(temp, win.start, win.end);
  return pts.length ? pts.reduce((a, b) => (b.v < a.v ? b : a)) : null;
}

export function lowest(temp: Point[], win: Window): number | null {
  return lowestPoint(temp, win)?.v ?? null;
}

/**
 * False when a wind vane is evidently stuck: a natural direction never reads
 * exactly 0° for every one of dozens of consecutive readings (Ward Peak's
 * vane did this for days while its speed and gusts varied normally).
 */
export function directionIsUsable(dir: Point[]): boolean {
  return dir.length < 8 || dir.some((p) => p.v !== 0);
}

export function latest(pts: Point[]): Point | null {
  return pts.length ? pts.reduce((a, b) => (b.t > a.t ? b : a)) : null;
}

export function synopticUrl(token: string): string {
  const ids = Object.values(STATIONS).map((s) => s.id).join(",");
  const params = new URLSearchParams({
    stid: ids,
    vars: "air_temp,snow_depth,precip_accum_fifteen_minute,wind_speed,wind_gust,wind_direction",
    units: "english",
    recent: "3000", // last 50 hours: covers the 48-hour snow total plus a margin
    token,
  });
  return `https://api.synopticdata.com/v2/stations/timeseries?${params}`;
}
