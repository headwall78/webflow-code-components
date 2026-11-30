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
  cardOpacity?: number;
  glassBlur?: number;
}

interface SynopticState {
  data: Record<string, StationSeries> | null;
  fetchedAt: number | null;
  error: string | null;
  loading: boolean;
}

/**
 * Fetches every station in one request (the Synoptic open-access plan allows
 * one concurrent request). Timer, tab-visibility and manual refreshes all go
 * through the same guarded load, and a failed refresh keeps the last good data.
 */
function useSynoptic(token: string, refreshMinutes: number) {
  const [state, setState] = React.useState<SynopticState>({
    data: null,
    fetchedAt: null,
    error: null,
    loading: true,
  });
  const loadRef = React.useRef<() => void>(() => {});

  React.useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let inFlight = false;
    let lastLoad = 0;
    const controller = new AbortController();

    async function load() {
      if (inFlight) return;
      inFlight = true;
      lastLoad = Date.now();
      setState((s) => ({ ...s, loading: true }));
      try {
        const res = await fetch(synopticUrl(token), { signal: controller.signal });
        const json = (await res.json()) as SynopticResponse;
        if (cancelled) return;
        if (json.SUMMARY?.RESPONSE_CODE !== 1) {
          const message = json.SUMMARY?.RESPONSE_MESSAGE ?? "Unknown error";
          setState((s) => ({ ...s, error: message, loading: false }));
          return;
        }
        setState({ data: parseSynoptic(json), fetchedAt: Date.now(), error: null, loading: false });
      } catch (err) {
        if (!cancelled && (err as Error).name !== "AbortError") {
          setState((s) => ({ ...s, error: "Couldn't reach the weather stations.", loading: false }));
        }
      } finally {
        inFlight = false;
      }
    }

    // Mobile browsers pause timers in background tabs; refresh on return.
    function onVisible() {
      if (document.visibilityState === "visible" && Date.now() - lastLoad > 60_000) load();
    }

    loadRef.current = load;
    load();
    const id = window.setInterval(load, Math.max(2, refreshMinutes) * 60_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, refreshMinutes]);

  const refresh = React.useCallback(() => loadRef.current(), []);
  return { ...state, refresh };
}

const fmtTemp = (t: number | null) => (t === null ? "—" : `${Math.round(t)}°`);

export function OvernightReport({
  token = "",
  title = "Overnight",
  freezingPoint = 32,
  nightStartHour = 18,
  nightEndHour = 8,
  liftCloseHour = 16,
  refreshMinutes = 5,
  backgroundOpacity = 30,
  cardOpacity = 35,
  glassBlur = 12,
}: OvernightReportProps) {
  const state = useSynoptic(token.trim(), refreshMinutes);
  const fraction = (pct: number) => Math.min(100, Math.max(0, pct)) / 100;
  const surface = {
    "--ovr-bg-alpha": fraction(backgroundOpacity),
    "--ovr-card-alpha": fraction(cardOpacity),
    "--ovr-blur": `${Math.max(0, glassBlur)}px`,
  } as React.CSSProperties;

  if (!token.trim()) {
    return (
      <section className="ovr ovr--message" style={surface}>
        <p>Add a Synoptic public token in this component's settings to load station data.</p>
      </section>
    );
  }
  if (!state.data || state.fetchedAt === null) {
    return (
      <section className="ovr ovr--message" role={state.error ? "alert" : undefined} aria-busy={state.loading} style={surface}>
        <p>{state.error ? `Station data unavailable: ${state.error}` : "Reading the stations…"}</p>
      </section>
    );
  }

  const { data, fetchedAt, loading, error, refresh } = state;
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
        <div className="ovr__status">
          <p className="ovr__meta">
            {win.label} · {clockLabel(win.start)} – {win.inProgress ? "now" : clockLabel(win.end)}
            {asOf && <> · as of {clockLabel(asOf.t)}</>}
          </p>
          <button
            type="button"
            className={`ovr__refresh${loading ? " is-loading" : ""}`}
            onClick={refresh}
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
