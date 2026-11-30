import * as React from "react";
import "./OvernightReport.css";
import {
  STATIONS,
  type StationKey,
  type StationSeries,
  type SynopticResponse,
  cardinal,
  clockLabel,
  hourLabel,
  hourlyBars,
  hoursAtOrBelow,
  latest,
  lowest,
  overnightWindow,
  parseSynoptic,
  snowfall,
  synopticUrl,
  toWall,
} from "./overnight";

export interface OvernightReportProps {
  token?: string;
  title?: string;
  freezingPoint?: number;
  nightStartHour?: number;
  nightEndHour?: number;
  liftCloseHour?: number;
  refreshMinutes?: number;
  backgroundOpacity?: number;
}

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: Record<string, StationSeries>; fetchedAt: number };

/**
 * Fetches every station in ONE request. Why: the Synoptic open-access plan
 * allows one request at a time, so separate requests per card could fail.
 */
function useSynoptic(token: string, refreshMinutes: number): State {
  const [state, setState] = React.useState<State>({ status: "loading" });

  React.useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      try {
        const res = await fetch(synopticUrl(token), { signal: controller.signal });
        const json = (await res.json()) as SynopticResponse;
        if (cancelled) return;
        if (json.SUMMARY?.RESPONSE_CODE !== 1) {
          setState({ status: "error", message: json.SUMMARY?.RESPONSE_MESSAGE ?? "Unknown error" });
          return;
        }
        setState({ status: "ready", data: parseSynoptic(json), fetchedAt: Date.now() });
      } catch (err) {
        if (!cancelled && (err as Error).name !== "AbortError") {
          setState({ status: "error", message: "Couldn't reach the weather stations." });
        }
      }
    }

    load();
    const id = window.setInterval(load, Math.max(2, refreshMinutes) * 60_000);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(id);
    };
  }, [token, refreshMinutes]);

  return state;
}

const fmtTemp = (t: number | null) => (t === null ? "—" : `${Math.round(t)}°`);

export function OvernightReport({
  token = "",
  title = "Overnight",
  freezingPoint = 32,
  nightStartHour = 18,
  nightEndHour = 8,
  liftCloseHour = 16,
  refreshMinutes = 10,
  backgroundOpacity = 30,
}: OvernightReportProps) {
  const state = useSynoptic(token.trim(), refreshMinutes);
  const surface = {
    "--ovr-bg-alpha": Math.min(100, Math.max(0, backgroundOpacity)) / 100,
  } as React.CSSProperties;

  if (!token.trim()) {
    return (
      <section className="ovr ovr--message" style={surface}>
        <p>Add a Synoptic public token in this component's settings to load station data.</p>
      </section>
    );
  }
  if (state.status === "loading") {
    return (
      <section className="ovr ovr--message" aria-busy="true" style={surface}>
        <p>Reading the stations…</p>
      </section>
    );
  }
  if (state.status === "error") {
    return (
      <section className="ovr ovr--message" role="alert" style={surface}>
        <p>Station data unavailable: {state.message}</p>
      </section>
    );
  }

  const { data, fetchedAt } = state;
  const nowWall = toWall(fetchedAt);
  const win = overnightWindow(nowWall, nightStartHour, nightEndHour);
  const empty: StationSeries = { temp: [], depth: [], speed: [], gust: [], dir: [] };
  const get = (k: StationKey) => data[STATIONS[k].id] ?? empty;

  const crest = get("crest");
  const bars = hourlyBars(crest.temp, win);
  const frozenHours = hoursAtOrBelow(crest.temp, win, freezingPoint);
  const baseLow = lowest(get("ovBase").temp, win);
  const crestLow = lowest(crest.temp, win);
  const inversion = baseLow !== null && crestLow !== null && baseLow < crestLow;

  const wind = { dir: latest(crest.dir), speed: latest(crest.speed), gust: latest(crest.gust) };
  const asOf = latest(crest.temp);

  // Chart scale: pad around the data and always include the freezing line.
  const temps = bars.flatMap((b) => (b.mean === null ? [] : [b.mean]));
  const lo = Math.floor(Math.min(freezingPoint, ...temps) - 4);
  const hi = Math.ceil(Math.max(freezingPoint, ...temps) + 4);
  const pct = (t: number) => ((t - lo) / (hi - lo)) * 100;

  const snowRows: { side: string; keys: StationKey[] }[] = [
    { side: "Olympic Valley", keys: ["ovBase", "ovUpper"] },
    { side: "Alpine", keys: ["alpBase", "alpUpper"] },
  ];

  return (
    <section className="ovr" aria-label={`${title}: ${win.label}`} style={surface}>
      <header className="ovr__head">
        <h2 className="ovr__title">{title}</h2>
        <p className="ovr__meta">
          {win.label} · {clockLabel(win.start)} – {win.inProgress ? "now" : clockLabel(win.end)}
          {asOf && <> · as of {clockLabel(asOf.t)}</>}
        </p>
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
          <h3 className="ovr__label">{STATIONS.crest.name} · {STATIONS.crest.elevation}</h3>
          <p className="ovr__frozen">
            <span className={`ovr__frozen-value${frozenHours > 0 ? " is-frozen" : ""}`}>{frozenHours}</span>
            <span className="ovr__frozen-unit">hrs at or below {freezingPoint}°</span>
          </p>
        </div>

        <div
          className="ovr__chart"
          role="img"
          aria-label={`Hourly crest temperatures, ${frozenHours} hours at or below ${freezingPoint} degrees`}
        >
          {/* Bars sit above a 1.25rem label strip, so offset the line by the same amount. */}
          <div
            className="ovr__freeze-line"
            style={{ bottom: `calc(1.25rem + (100% - 1.25rem) * ${pct(freezingPoint) / 100})` }}
          >
            <span>{freezingPoint}°</span>
          </div>
          {bars.map((b, i) => (
            <div className="ovr__bar-slot" key={b.hour} title={`${b.label}: ${fmtTemp(b.mean)}`}>
              <div
                className={`ovr__bar${b.mean !== null && b.mean <= freezingPoint ? " is-frozen" : ""}`}
                style={{ height: b.mean === null ? 0 : `${Math.max(2, pct(b.mean))}%` }}
              />
              <span className="ovr__bar-label">{i % 2 === 0 ? b.label : ""}</span>
            </div>
          ))}
        </div>

        <div className="ovr__facts">
          <div className="ovr__fact">
            <span className="ovr__fact-label">Low · base 6,237′</span>
            <span className="ovr__fact-value">{fmtTemp(baseLow)}</span>
          </div>
          <div className="ovr__fact">
            <span className="ovr__fact-label">Low · crest 8,700′</span>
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
