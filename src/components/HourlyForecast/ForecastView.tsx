import * as React from "react";
import { cardinal, clockLabel, hourLabel } from "../../lib/time";
import { type Forecast, type Side, SIDES, eastWind, feet, inches, skiDay, summarize } from "./forecast";

const HOUR = 3_600_000;

export interface ForecastViewProps {
  forecast: Forecast | null;
  side: Side;
  onSide: (side: Side) => void;
  /** Pacific wall-clock "now". */
  nowWall: number;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  title: string;
  hoursShown: number;
  skiStartHour: number;
  skiEndHour: number;
  eastWindMph: number;
  style?: React.CSSProperties;
}

function WindArrow({ deg }: { deg: number }) {
  // Points where the wind is blowing TO: opposite of the reported direction.
  return (
    <span className="fc__arrow" aria-hidden="true" style={{ transform: `rotate(${deg + 180}deg)` }}>
      ↑
    </span>
  );
}

export function ForecastView({
  forecast,
  side,
  onSide,
  nowWall,
  loading,
  error,
  onRefresh,
  title,
  hoursShown,
  skiStartHour,
  skiEndHour,
  eastWindMph,
  style,
}: ForecastViewProps) {
  const listRef = React.useRef<HTMLOListElement>(null);
  const scroll = (dir: 1 | -1) =>
    listRef.current?.scrollBy({ left: dir * listRef.current.clientWidth * 0.8, behavior: "smooth" });

  const currentHour = Math.floor(nowWall / HOUR) * HOUR;
  const hours = forecast?.hours.filter((h) => h.t >= currentHour).slice(0, hoursShown) ?? [];
  const day = forecast ? skiDay(forecast.hours, nowWall, skiStartHour, skiEndHour) : [];
  const dayIsToday = day.length > 0 && new Date(day[0].t).getUTCDate() === new Date(nowWall).getUTCDate();
  const summary = day.length ? summarize(day, SIDES[side].baseFt) : null;
  const east = day.length ? eastWind(day, eastWindMph) : null;
  const isSkiHour = (t: number) => {
    const h = new Date(t).getUTCHours();
    return h >= skiStartHour && h < skiEndHour;
  };

  return (
    <section className="fc" aria-label={`${title}: ${side}`} style={style}>
      <header className="fc__head">
        <h2 className="fc__title">{title}</h2>
        <div className="fc__status">
          {forecast && <p className="fc__meta">NWS · updated {clockLabel(forecast.updated)}</p>}
          <button
            type="button"
            className={`fc__refresh${loading ? " is-loading" : ""}`}
            onClick={onRefresh}
            disabled={loading}
            aria-label={loading ? "Refreshing forecast" : "Refresh forecast"}
          >
            <span className="fc__refresh-icon" aria-hidden="true">↻</span>
            <span>{loading ? "Refreshing" : "Refresh"}</span>
          </button>
        </div>
      </header>

      <div className="fc__toggle" role="group" aria-label="Side of the mountain">
        {(Object.keys(SIDES) as Side[]).map((s) => (
          <button key={s} type="button" aria-pressed={s === side} onClick={() => onSide(s)}>
            {s}
          </button>
        ))}
      </div>

      {error && (
        <p className="fc__note" role="status">
          {forecast ? `Couldn't refresh (${error}). Showing the last forecast.` : `Forecast unavailable: ${error}`}
        </p>
      )}
      {!forecast && !error && <p className="fc__note">Loading the forecast…</p>}

      {forecast && summary && (
        <>
          {(east || summary.rainAtBase) && (
            <div className="fc__alerts">
              {east && (
                <p className="fc__alert fc__alert--wind">
                  <strong>East wind {dayIsToday ? "today" : "tomorrow"}:</strong> {east.directions.join("/")}{" "}
                  {east.minMph === east.maxMph ? east.maxMph : `${east.minMph}–${east.maxMph}`} mph
                  {east.maxGustMph !== null && `, gusts ${east.maxGustMph}`} · {hourLabel(east.from)}–{hourLabel(east.to)}
                </p>
              )}
              {summary.rainAtBase && summary.snowLevelHighFt !== null && (
                <p className="fc__alert fc__alert--rain">
                  <strong>Rain at the base:</strong> snow level up to {feet(summary.snowLevelHighFt)}, above the{" "}
                  {feet(SIDES[side].baseFt)} base
                </p>
              )}
            </div>
          )}

          <div className="fc__day">
            <h3 className="fc__label">
              {dayIsToday ? "Today" : "Tomorrow"} · {hourLabel(day[0].t)}–{hourLabel(day[day.length - 1].t + HOUR)}
            </h3>
            <dl className="fc__day-facts">
              <div>
                <dt>Snow</dt>
                <dd>{inches(summary.snowIn)}</dd>
              </div>
              {summary.snowLevelLowFt !== null && summary.snowLevelHighFt !== null && (
                <div>
                  <dt>Snow level</dt>
                  <dd>
                    {feet(summary.snowLevelLowFt) === feet(summary.snowLevelHighFt)
                      ? feet(summary.snowLevelLowFt)
                      : `${feet(summary.snowLevelLowFt)}–${feet(summary.snowLevelHighFt)}`}
                  </dd>
                </div>
              )}
              {summary.maxGustMph !== null && (
                <div>
                  <dt>Gusts to</dt>
                  <dd>{summary.maxGustMph} mph</dd>
                </div>
              )}
            </dl>
          </div>

          <div className="fc__strip">
            <button type="button" className="fc__nav fc__nav--prev" onClick={() => scroll(-1)} aria-label="Earlier hours">
              ‹
            </button>
            <ol className="fc__hours" ref={listRef} aria-label="Hourly forecast">
              {hours.map((h, i) => (
                <li key={h.t} className={`fc__hour${isSkiHour(h.t) ? " is-ski" : ""}${i === 0 ? " is-now" : ""}`}>
                  <span className="fc__hour-time">{i === 0 ? "Now" : hourLabel(h.t)}</span>
                  <span className="fc__hour-temp">{h.temp}°</span>
                  <span className="fc__hour-summary">{h.summary}</span>
                  <span className="fc__hour-row">
                    <span className="fc__hour-key">Precip</span> {h.precipChance ?? 0}%
                  </span>
                  {h.windDeg !== null && h.windMph !== null && (
                    <span className="fc__hour-row fc__hour-wind">
                      <WindArrow deg={h.windDeg} />
                      {cardinal(h.windDeg)} {Math.round(h.windMph)}
                      {h.gustMph !== null && <small> g{Math.round(h.gustMph)}</small>}
                    </span>
                  )}
                  {h.snowIn !== null && h.snowIn >= 0.05 && (
                    <span className="fc__hour-row fc__hour-snow">
                      <span className="fc__hour-key">Snow</span> {h.snowIn < 0.1 ? "<0.1″" : `${h.snowIn.toFixed(1)}″`}
                    </span>
                  )}
                  {h.snowLevelFt !== null && (
                    <span className="fc__hour-row">
                      <span className="fc__hour-key">SL</span> {feet(h.snowLevelFt)}
                    </span>
                  )}
                </li>
              ))}
            </ol>
            <button type="button" className="fc__nav fc__nav--next" onClick={() => scroll(1)} aria-label="Later hours">
              ›
            </button>
          </div>

          <p className="fc__foot">
            NWS forecast for the {side} grid cell (about 2.5 km across). SL = snow level. Wind direction is where it
            blows from; arrows show where it blows to.
          </p>
        </>
      )}
    </section>
  );
}
