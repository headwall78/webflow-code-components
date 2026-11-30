import * as React from "react";
import { CrestChart } from "./CrestChart";
import {
  STATIONS,
  type StationKey,
  type StationSeries,
  cardinal,
  clockLabel,
  hourLabel,
  hoursAtOrBelow,
  latest,
  lowest,
  overnightWindow,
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
  const nowWall = toWall(fetchedAt);
  const win = overnightWindow(nowWall, nightStartHour, nightEndHour);
  const empty: StationSeries = { temp: [], depth: [], speed: [], gust: [], dir: [] };
  const get = (k: StationKey) => data[STATIONS[k].id] ?? empty;

  const crest = get("crest");
  const frozenHours = hoursAtOrBelow(crest.temp, win, freezingPoint);
  const baseLow = lowest(get("ovBase").temp, win);
  const crestLow = lowest(crest.temp, win);
  const inversion = baseLow !== null && crestLow !== null && baseLow < crestLow;

  const wind = { dir: latest(crest.dir), speed: latest(crest.speed), gust: latest(crest.gust) };
  const asOf = latest(crest.temp);

  const snowRows: { side: string; keys: StationKey[] }[] = [
    { side: "Olympic Valley", keys: ["ovBase", "ovUpper"] },
    { side: "Alpine", keys: ["alpBase", "alpUpper"] },
  ];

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
        <h3 className="ovr__label">New snow</h3>
        <div className="ovr__snow">
          {snowRows.map((row) => (
            <div className="ovr__snow-row" key={row.side}>
              {row.keys.map((k) => {
                const s = snowfall(get(k).depth, nowWall, liftCloseHour);
                const station = STATIONS[k];
                const inches = (n: number | null) => (n === null ? "—" : `+${n}″`);
                return (
                  <div className={`ovr__tile${s.sinceClose ? " ovr__tile--fresh" : ""}`} key={k}>
                    <span className="ovr__tile-name">{station.name}</span>
                    <span className="ovr__tile-elev">{station.elevation}</span>
                    {s.sinceClose === null && s.depth === null ? (
                      <span className="ovr__tile-off">Sensor not reporting</span>
                    ) : (
                      <>
                        <span className="ovr__tile-value">{inches(s.sinceClose)}</span>
                        <span className="ovr__tile-caption">since lifts closed {hourLabel(Date.UTC(2000, 0, 1, liftCloseHour))}</span>
                        <dl className="ovr__tile-totals">
                          <div><dt>24 hr</dt><dd>{inches(s.past24)}</dd></div>
                          <div><dt>48 hr</dt><dd>{inches(s.past48)}</dd></div>
                          <div><dt>Depth</dt><dd>{s.depth === null ? "—" : `${s.depth}″`}</dd></div>
                        </dl>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* ---------- Crest temperature ---------- */}
      <div className="ovr__block">
        <div className="ovr__chart-head">
          <div>
            <h3 className="ovr__label">{STATIONS.crest.name} · {STATIONS.crest.elevation}</h3>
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

        <CrestChart temp={crest.temp} win={win} freezingPoint={freezingPoint} frozenHours={frozenHours} />

        <div className="ovr__facts">
          <div className="ovr__fact">
            <span className="ovr__fact-label">Overnight low · base 6,237′</span>
            <span className="ovr__fact-value">{fmtTemp(baseLow)}</span>
          </div>
          <div className="ovr__fact">
            <span className="ovr__fact-label">Overnight low · crest 8,700′</span>
            <span className="ovr__fact-value">{fmtTemp(crestLow)}</span>
          </div>
          <div className="ovr__fact">
            <span className="ovr__fact-label">Crest wind now</span>
            <span className="ovr__fact-value">
              {wind.dir && wind.speed ? (
                <>
                  <span
                    className="ovr__arrow"
                    aria-hidden="true"
                    // Arrow points where the wind is blowing TO: opposite of where it comes from.
                    style={{ transform: `rotate(${wind.dir.v + 180}deg)` }}
                  >
                    ↑
                  </span>
                  {cardinal(wind.dir.v)} {Math.round(wind.speed.v)}
                  {wind.gust && <small> g{Math.round(wind.gust.v)}</small>}
                </>
              ) : (
                "—"
              )}
            </span>
          </div>
        </div>
        {inversion && (
          <p className="ovr__badge">Inversion: the base got colder than the crest</p>
        )}
      </div>
    </section>
  );
}
