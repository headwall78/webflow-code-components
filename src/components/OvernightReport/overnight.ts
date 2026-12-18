// Data logic for the OvernightReport component, kept free of React so it can
// be tested on its own against live station data.
//
// Sources (both public, no key, and both allow browser requests):
// - NWS observations (api.weather.gov) for temperature and wind.
// - USDA NRCS AWDB for the Gold Coast SNOTEL's snow depth and precipitation
//   gauge, the only snow and precipitation sensors still publicly available
//   for these stations.

import { toWall, hourLabel, shortTime, clockLabel, cardinal } from "../../lib/time";

export { toWall, hourLabel, shortTime, clockLabel, cardinal };

export const STATIONS = {
  ovBase: { id: "OVBOW", name: "Olympic Valley base", elevation: "6,237′" },
  // Read from AWDB (see GOLD_COAST_TRIPLET); the others come from NWS.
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
  /** The precipitation gauge's running total (melted water, inches). */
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

// ---------------------------------------------------------------- fetching

/** The Gold Coast SNOTEL in NRCS's station-triplet form. */
export const GOLD_COAST_TRIPLET = "784:CA:SNTL";
/** 50 hours: covers the 48-hour totals plus a margin. */
const HISTORY = 50 * HOUR;
/** The precipitation gauge drifts by this much with nothing falling (inches). */
const GAUGE_DRIFT = 0.1;
/** AWDB reports in Pacific Standard Time all year, with no offset in the string. */
const PST_OFFSET = 8 * HOUR;

const noSeries = (): StationSeries => ({ temp: [], depth: [], precip: [], speed: [], gust: [], dir: [] });
const pad = (n: number) => String(n).padStart(2, "0");

export function nwsObservationsUrl(stationId: string, now: number): string {
  // NWS rejects fractional seconds, so trim them from the ISO time.
  const start = new Date(now - HISTORY).toISOString().replace(/\.\d{3}Z$/, "Z");
  return `https://api.weather.gov/stations/${stationId}/observations?${new URLSearchParams({ start })}`;
}

function pstString(ms: number): string {
  const d = new Date(ms - PST_OFFSET);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function awdbUrl(now: number): string {
  const params = new URLSearchParams({
    stationTriplets: GOLD_COAST_TRIPLET,
    elements: "SNWD,PREC",
    duration: "HOURLY",
    beginDate: pstString(now - HISTORY),
    endDate: pstString(now + HOUR),
  });
  return `https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data?${params}`;
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, headers: { Accept: "application/geo+json, application/json" } });
  if (!res.ok) throw new Error(`${new URL(url).hostname} returned ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Fetches every station in parallel, keyed by station ID. A station that
 * fails is left out, so one flaky station doesn't blank the report; only when
 * every request fails does this throw.
 */
export async function fetchStations(signal?: AbortSignal): Promise<Record<string, StationSeries>> {
  const now = Date.now();
  const nws = Object.values(STATIONS).filter((s) => s.id !== STATIONS.ovUpper.id);
  const requests: Promise<[string, StationSeries]>[] = [
    ...nws.map(async (s): Promise<[string, StationSeries]> => [
      s.id,
      parseNwsObservations(await getJson<NwsObservations>(nwsObservationsUrl(s.id, now), signal)),
    ]),
    getJson<AwdbResponse>(awdbUrl(now), signal).then((json): [string, StationSeries] => [STATIONS.ovUpper.id, parseAwdb(json)]),
  ];
  const results = await Promise.allSettled(requests);
  const loaded = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (!loaded.length) {
    const first = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if ((first?.reason as Error)?.name === "AbortError") throw first!.reason;
    throw new Error("Couldn't reach the weather stations.");
  }
  return Object.fromEntries(loaded);
}

// ---------------------------------------------------------------- parsing

type NwsValue = { unitCode: string; value: number | null; qualityControl?: string };

export type NwsObservations = {
  features: { properties: { timestamp: string } & Partial<Record<string, NwsValue | unknown>> }[];
};

const CONVERT: Record<string, (v: number) => number> = {
  "wmoUnit:degC": (c) => (c * 9) / 5 + 32,
  "wmoUnit:degF": (f) => f,
  "wmoUnit:km_h-1": (kmh) => kmh / 1.609344,
  "wmoUnit:m_s-1": (ms) => ms * 2.236936,
  "wmoUnit:degree_(angle)": (deg) => deg,
};

/**
 * One NWS observation value in our units (°F, mph, degrees), or null when
 * it's empty, failed NWS quality control ("X") or uses a unit we don't know.
 */
function nwsReading(raw: unknown): number | null {
  const value = raw as NwsValue | null | undefined;
  if (!value || typeof value.value !== "number" || !Number.isFinite(value.value)) return null;
  if (value.qualityControl === "X") return null;
  const convert = CONVERT[value.unitCode];
  return convert ? convert(value.value) : null;
}

export function parseNwsObservations(json: NwsObservations): StationSeries {
  const series = noSeries();
  const fields = [
    ["temperature", series.temp],
    ["windSpeed", series.speed],
    ["windGust", series.gust],
    ["windDirection", series.dir],
  ] as const;
  for (const { properties: p } of json.features ?? []) {
    const t = toWall(Date.parse(p.timestamp));
    for (const [field, points] of fields) {
      const v = nwsReading(p[field]);
      if (v !== null) points.push({ t, v });
    }
  }
  return series;
}

export type AwdbResponse = {
  stationTriplet: string;
  data: { stationElement: { elementCode: string }; values: { date: string; value?: number | null }[] }[];
}[];

/** "2026-12-18 07:00" in Pacific Standard Time → Pacific wall-clock time. */
function awdbTime(date: string): number {
  const [y, m, d, h, min] = date.split(/[- :]/).map(Number);
  return toWall(Date.UTC(y, m - 1, d, h, min) + PST_OFFSET);
}

export function parseAwdb(json: AwdbResponse): StationSeries {
  const series = noSeries();
  const target: Record<string, Point[]> = { SNWD: series.depth, PREC: series.precip };
  for (const element of json[0]?.data ?? []) {
    const points = target[element.stationElement.elementCode];
    if (!points) continue;
    for (const { date, value } of element.values) {
      if (typeof value === "number" && Number.isFinite(value)) points.push({ t: awdbTime(date), v: value });
    }
  }
  return series;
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
  const change = smoothedChange(depth, from, to);
  return change === null ? null : Math.max(0, Math.round(change));
}

/**
 * How much a jittery running value rose between two times. Each end is the
 * median of the readings around it rather than a single reading, so one bad
 * reading or a sensor wobbling up and down doesn't register as a change.
 */
function smoothedChange(pts: Point[], from: number, to: number): number | null {
  const a = median(within(pts, from - HOUR, from + HOUR).map((p) => p.v));
  const b = median(within(pts, to - 1.5 * HOUR, to).map((p) => p.v));
  return a === null || b === null ? null : b - a;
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
 * Precipitation (melted water, inches) between two times: the rise in the
 * gauge's running total, to the tenth of an inch the gauge reports.
 *
 * The gauge drifts between neighbouring tenths for hours at a time with
 * nothing falling (Gold Coast sat between 11.5 and 11.6 through a dry week in
 * Dec 2026), so adding up every rise would invent precipitation, and even
 * comparing smoothed ends can land a tenth apart. A rise of 0.1″ or less is
 * therefore treated as drift. Real 0.1″ nights (about an inch of snow) are
 * lost, but the snow-depth reading beside it still shows them.
 *
 * Never negative (the total drops when the gauge is emptied). Returns null
 * when the gauge has no readings at either end, so a missing gauge isn't shown
 * as a dry night.
 */
export function precipBetween(gauge: Point[], from: number, to: number): number | null {
  const change = smoothedChange(gauge, from, to);
  if (change === null) return null;
  const tenths = Math.round(change * 10) / 10;
  return tenths > GAUGE_DRIFT ? tenths : 0;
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
