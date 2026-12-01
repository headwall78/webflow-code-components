import * as React from "react";
import { TempChart } from "./TempChart";
import {
  STATIONS,
  type StationKey,
  type StationSeries,
  cardinal,
  clockLabel,
  directionIsUsable,
  hourLabel,
  hoursAtOrBelow,
  latest,
  lowest,
  overnightWindow,
  precipitation,
  snowfall,
  toWall,
} from "./overnight";

export interface OvernightViewProps {
  data: Record<string, StationSeries>;
  /** When the data was fetched (real time, ms). */
  fetchedAt: number;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  title: string;
  freezingPoint: number;
  nightStartHour: number;
  nightEndHour: number;
  liftCloseHour: number;
  style?: React.CSSProperties;
}

const fmtTemp = (t: number | null) => (t === null ? "—" : `${Math.round(t)}°`);
const fmtSnow = (n: number | null) => (n === null ? "—" : `+${n}″`);
const fmtWater = (n: number | null) => (n === null ? "—" : `${n.toFixed(2)}″`);

/** Stations the overnight temperature chart can switch between. */
const CHART_STATIONS = ["crest", "scott", "ovBase"] as const satisfies readonly StationKey[];
type ChartStation = (typeof CHART_STATIONS)[number];
const CHART_TABS: Record<ChartStation, string> = { crest: "Sierra Crest", scott: "Scott Peak", ovBase: "OV base" };

interface Wind {
  dir: { v: number } | null;
  speed: { v: number } | null;
  gust: { v: number } | null;
}

/** Latest wind for one station. `optional` drops the card when the station reports no wind speed. */
function WindFact({ label, wind, optional = false }: { label: string; wind: Wind; optional?: boolean }) {
  if (optional && !wind.speed) return null;
  return (
    <div className="ovr__fact">
      <span className="ovr__fact-label">{label}</span>
      <span className="ovr__fact-value">
        {wind.speed ? (
          <>
            {wind.dir && (
              <span
                className="ovr__arrow"
                aria-hidden="true"
                // Arrow points where the wind is blowing TO: opposite of where it comes from.
                style={{ transform: `rotate(${wind.dir.v + 180}deg)` }}
              >
                ↑
              </span>
            )}
            {wind.dir && `${cardinal(wind.dir.v)} `}
            {Math.round(wind.speed.v)}
            {wind.gust && <small> g{Math.round(wind.gust.v)}</small>}
          </>
        ) : (
          "—"
        )}
      </span>
    </div>
  );
}

/** Renders the report from already-fetched station data. */
export function OvernightView({
  data,
  fetchedAt,
  loading,
  error,
  onRefresh,
  title,
  freezingPoint,
  nightStartHour,
  nightEndHour,
  liftCloseHour,
  style,
}: OvernightViewProps) {
  const [chartKey, setChartKey] = React.useState<ChartStation>("crest");
  const nowWall = toWall(fetchedAt);
  const win = overnightWindow(nowWall, nightStartHour, nightEndHour);
  const empty: StationSeries = { temp: [], depth: [], precip: [], speed: [], gust: [], dir: [] };
  const get = (k: StationKey) => data[STATIONS[k].id] ?? empty;

  const crest = get("crest");
  const charted = get(chartKey);
  const frozenHours = hoursAtOrBelow(charted.temp, win, freezingPoint);
  const baseLow = lowest(get("ovBase").temp, win);
  const crestLow = lowest(crest.temp, win);
  const inversion = baseLow !== null && crestLow !== null && baseLow < crestLow;

  const windOf = (series: StationSeries) => ({
    dir: directionIsUsable(series.dir) ? latest(series.dir) : null,
    speed: latest(series.speed),
    gust: latest(series.gust),
  });
  const wind = windOf(crest);
  const wardWind = windOf(get("alpUpper"));
  const asOf = latest(crest.temp);

  // Upper mountain first: Gold Coast is the only station with a working snow-depth sensor.
  const tileStations: StationKey[] = ["ovUpper", "ovBase", "alpUpper", "alpBase"];
  const closeLabel = hourLabel(Date.UTC(2000, 0, 1, liftCloseHour));

  return (
    <section className="ovr" aria-label={`${title}: ${win.label}`} style={style}>
      <header className="ovr__head">
        <h2 className="ovr__title">{title}</h2>
        <div className="ovr__status">
          <p className="ovr__meta">
            {win.label} · {clockLabel(win.start)} – {win.inProgress ? "now" : clockLabel(win.end)}
            {asOf && <> · as of {clockLabel(asOf.t)}</>}
          </p>
          <button
            type="button"
            className={`ovr__refresh${loading ? " is-loading" : ""}`}
            onClick={onRefresh}
            disabled={loading}
            aria-label={loading ? "Refreshing station data" : "Refresh station data"}
          >
            <span className="ovr__refresh-icon" aria-hidden="true">↻</span>
            <span className="ovr__refresh-text">{loading ? "Refreshing" : "Refresh"}</span>
          </button>
        </div>
        {error && (
          <p className="ovr__stale" role="status">
            Couldn't refresh ({error.replace(/\.$/, "")}). Showing data from {clockLabel(toWall(fetchedAt))}.
          </p>
        )}
      </header>

      {/* ---------- New snow ---------- */}
      <div className="ovr__block">
        <h3 className="ovr__label">New snow &amp; precipitation</h3>
        <div className="ovr__snow">
          {tileStations.map((k) => {
            const series = get(k);
            // A station with neither snow nor precipitation data has nothing to show here.
            if (!series.depth.length && !series.precip.length) return null;
            const station = STATIONS[k];
            const snow = snowfall(series.depth, nowWall, liftCloseHour);
            const water = precipitation(series.precip, nowWall, liftCloseHour);
            const hasSnow = snow.sinceClose !== null || snow.depth !== null;
            const hasWater = water.sinceClose !== null;
            const fresh = hasSnow ? !!snow.sinceClose : hasWater && !!water.sinceClose;
            return (
              <div className={`ovr__tile${fresh ? " ovr__tile--fresh" : ""}`} key={k}>
                <span className="ovr__tile-name">{station.name}</span>
                <span className="ovr__tile-elev">{station.elevation}</span>
                {hasSnow ? (
                  <>
                    <span className="ovr__tile-value">{fmtSnow(snow.sinceClose)}</span>
                    <span className="ovr__tile-caption">snow since lifts closed {closeLabel}</span>
                    <dl className="ovr__tile-totals">
                      <div><dt>24 hr</dt><dd>{fmtSnow(snow.past24)}</dd></div>
                      <div><dt>48 hr</dt><dd>{fmtSnow(snow.past48)}</dd></div>
                      <div><dt>Depth</dt><dd>{snow.depth === null ? "—" : `${snow.depth}″`}</dd></div>
                    </dl>
                  </>
                ) : hasWater ? (
                  <>
                    <span className="ovr__tile-value">{fmtWater(water.sinceClose)}</span>
                    <span className="ovr__tile-caption">precipitation since lifts closed {closeLabel}</span>
                    <dl className="ovr__tile-totals">
                      <div><dt>24 hr</dt><dd>{fmtWater(water.past24)}</dd></div>
                      <div><dt>48 hr</dt><dd>{fmtWater(water.past48)}</dd></div>
                    </dl>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* ---------- Overnight temperature ---------- */}
      <div className="ovr__block">
        <div className="ovr__toggle" role="group" aria-label="Temperature chart station">
          {CHART_STATIONS.map((k) => (
            <button key={k} type="button" aria-pressed={k === chartKey} onClick={() => setChartKey(k)}>
              {CHART_TABS[k]}
            </button>
          ))}
        </div>
        <div className="ovr__chart-head">
          <div>
            <h3 className="ovr__label">{STATIONS[chartKey].name} · {STATIONS[chartKey].elevation}</h3>
            <p className="ovr__window">
              Overnight · {clockLabel(win.start)} – {clockLabel(win.axisEnd)}
            </p>
          </div>
          <p className="ovr__frozen">
            <span className={`ovr__frozen-value${frozenHours > 0 ? " is-frozen" : ""}`}>{frozenHours}</span>
            <span className="ovr__frozen-unit">
              hrs at or below {freezingPoint}°
              <br />
              {win.inProgress ? `since ${clockLabel(win.start)}` : `${clockLabel(win.start)} – ${clockLabel(win.end)}`}
            </span>
          </p>
        </div>

        <TempChart name={STATIONS[chartKey].name} temp={charted.temp} win={win} freezingPoint={freezingPoint} frozenHours={frozenHours} />

        <div className="ovr__facts">
          <div className="ovr__fact">
            <span className="ovr__fact-label">Overnight low · base 6,237′</span>
            <span className="ovr__fact-value">{fmtTemp(baseLow)}</span>
          </div>
          <div className="ovr__fact">
            <span className="ovr__fact-label">Overnight low · crest 8,700′</span>
            <span className="ovr__fact-value">{fmtTemp(crestLow)}</span>
          </div>
          <WindFact label="Crest wind now" wind={wind} />
          <WindFact label="Ward Peak wind now" wind={wardWind} optional />
        </div>
        {inversion && (
          <p className="ovr__badge">Inversion: the base got colder than the crest</p>
        )}
      </div>
    </section>
  );
}
