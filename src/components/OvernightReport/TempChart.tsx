import * as React from "react";
import { type Point, type Window, clockLabel, hourLabel, lowestPoint, pointsIn, shortTime } from "./overnight";

const HOUR = 3_600_000;
const GAP = 45 * 60_000; // readings further apart than this break the line
const W = 1000;
const H = 200;

interface TempChartProps {
  /** Station name, for the screen-reader summary. */
  name: string;
  temp: Point[];
  win: Window;
  freezingPoint: number;
  frozenHours: number;
}

/** Splits readings into runs without data gaps, so a missing hour isn't drawn as a straight line. */
function runs(pts: Point[]): Point[][] {
  const out: Point[][] = [];
  for (const p of pts) {
    const run = out[out.length - 1];
    if (run && p.t - run[run.length - 1].t <= GAP) run.push(p);
    else out.push([p]);
  }
  return out;
}

/** Keeps annotation labels inside the plot near its left and right edges. */
function edgeClass(px: number): string {
  if (px < W * 0.15) return " is-start";
  if (px > W * 0.85) return " is-end";
  return "";
}

export function TempChart({ name, temp, win, freezingPoint, frozenHours }: TempChartProps) {
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const pts = pointsIn(temp, win);
  const low = lowestPoint(temp, win);

  const values = pts.map((p) => p.v);
  const lo = Math.floor(Math.min(freezingPoint, ...values) - 3);
  const hi = Math.ceil(Math.max(freezingPoint, ...values) + 3);
  const span = win.axisEnd - win.start;

  const x = (t: number) => ((t - win.start) / span) * W;
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
  const left = (t: number) => `${(x(t) / W) * 100}%`;
  const top = (v: number) => `${(y(v) / H) * 100}%`;
  const fy = y(freezingPoint);

  const segments = runs(pts);
  const line = segments
    .map((r) => r.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(""))
    .join("");
  // Area between the line and the freezing line; clipped below so only frozen stretches show.
  const area = segments
    .map((r) => {
      const path = r.map((p) => `L${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
      return `M${x(r[0].t).toFixed(1)},${fy.toFixed(1)}${path}L${x(r[r.length - 1].t).toFixed(1)},${fy.toFixed(1)}Z`;
    })
    .join("");

  const ticks: number[] = [];
  for (let t = win.start; t < win.axisEnd; t += 3 * HOUR) ticks.push(t);
  ticks.push(win.axisEnd);

  const range = `${clockLabel(win.start)} – ${win.inProgress ? "now" : clockLabel(win.axisEnd)}`;
  const summary =
    `${name} temperature from ${range}. ${frozenHours} hours at or below ${freezingPoint} degrees.` +
    (low ? ` Low ${Math.round(low.v)} degrees at ${clockLabel(low.t)}.` : "");

  return (
    <figure className="chart" aria-label={summary}>
      <div className="chart__plot">
        <svg className="chart__svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <clipPath id={`${id}-above`}>
              <rect x="0" y="0" width={W} height={fy} />
            </clipPath>
            <clipPath id={`${id}-below`}>
              <rect x="0" y={fy} width={W} height={H - fy} />
            </clipPath>
          </defs>
          <line className="chart__freeze" x1="0" x2={W} y1={fy} y2={fy} vectorEffect="non-scaling-stroke" />
          <path className="chart__area" d={area} clipPath={`url(#${id}-below)`} />
          <path className="chart__line chart__line--thaw" d={line} clipPath={`url(#${id}-above)`} vectorEffect="non-scaling-stroke" />
          <path className="chart__line chart__line--frozen" d={line} clipPath={`url(#${id}-below)`} vectorEffect="non-scaling-stroke" />
          {win.inProgress && (
            <line className="chart__now" x1={x(win.end)} x2={x(win.end)} y1="0" y2={H} vectorEffect="non-scaling-stroke" />
          )}
        </svg>

        <span className="chart__freeze-label" style={{ top: top(freezingPoint) }}>
          {freezingPoint}°
        </span>
        {low && (
          <span
            className={`chart__low${edgeClass(x(low.t))}${low.v <= freezingPoint ? " is-frozen" : ""}`}
            style={{ left: left(low.t), top: top(low.v) }}
          >
            <span className="chart__low-text">
              Low {Math.round(low.v)}° · {shortTime(low.t)}
            </span>
          </span>
        )}
        {win.inProgress && (
          <span className="chart__now-label" style={{ left: left(win.end) }}>
            now
          </span>
        )}
      </div>

      <div className="chart__axis" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} style={{ left: left(t) }}>
            {hourLabel(t)}
          </span>
        ))}
      </div>
    </figure>
  );
}
