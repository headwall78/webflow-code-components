import * as React from "react";
import "./HourlyForecast.css";
import { toWall } from "../../lib/time";
import { ForecastView } from "./ForecastView";
import { type Forecast, type Side, SIDES, fetchForecast } from "./forecast";

export interface HourlyForecastProps {
  title?: string;
  defaultSide?: Side;
  hoursShown?: number;
  skiStartHour?: number;
  skiEndHour?: number;
  eastWindMph?: number;
  refreshMinutes?: number;
  backgroundOpacity?: number;
  cardOpacity?: number;
  glassBlur?: number;
}

interface ForecastState {
  bySide: Partial<Record<Side, Forecast>>;
  fetchedAt: number;
  loading: boolean;
  error: string | null;
}

/**
 * Loads the selected side's forecast, keeping each side's last result so
 * switching back is instant. Refreshes on an interval, when the tab becomes
 * visible again, and on demand.
 */
function useForecast(side: Side, refreshMinutes: number) {
  const [state, setState] = React.useState<ForecastState>({
    bySide: {},
    fetchedAt: Date.now(),
    loading: true,
    error: null,
  });
  const loadRef = React.useRef<() => void>(() => {});

  React.useEffect(() => {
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
        const forecast = await fetchForecast(side, controller.signal);
        if (cancelled) return;
        setState((s) => ({
          bySide: { ...s.bySide, [side]: forecast },
          fetchedAt: Date.now(),
          loading: false,
          error: null,
        }));
      } catch (err) {
        if (!cancelled && (err as Error).name !== "AbortError") {
          setState((s) => ({ ...s, loading: false, error: (err as Error).message || "Couldn't reach the NWS." }));
        }
      } finally {
        inFlight = false;
      }
    }

    function onVisible() {
      if (document.visibilityState === "visible" && Date.now() - lastLoad > 5 * 60_000) load();
    }

    loadRef.current = load;
    load();
    const id = window.setInterval(load, Math.max(5, refreshMinutes) * 60_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [side, refreshMinutes]);

  const refresh = React.useCallback(() => loadRef.current(), []);
  return { ...state, forecast: state.bySide[side] ?? null, refresh };
}

export function HourlyForecast({
  title = "Hourly forecast",
  defaultSide = "Olympic Valley",
  hoursShown = 24,
  skiStartHour = 8,
  skiEndHour = 16,
  eastWindMph = 15,
  refreshMinutes = 30,
  backgroundOpacity = 30,
  cardOpacity = 35,
  glassBlur = 12,
}: HourlyForecastProps) {
  const [side, setSide] = React.useState<Side>(defaultSide in SIDES ? defaultSide : "Olympic Valley");
  const state = useForecast(side, refreshMinutes);

  const fraction = (pct: number) => Math.min(100, Math.max(0, pct)) / 100;
  const style = {
    "--fc-bg-alpha": fraction(backgroundOpacity),
    "--fc-card-alpha": fraction(cardOpacity),
    "--fc-blur": `${Math.max(0, glassBlur)}px`,
  } as React.CSSProperties;

  return (
    <ForecastView
      forecast={state.forecast}
      side={side}
      onSide={setSide}
      nowWall={toWall(state.fetchedAt)}
      loading={state.loading}
      error={state.error}
      onRefresh={state.refresh}
      title={title}
      hoursShown={hoursShown}
      skiStartHour={skiStartHour}
      skiEndHour={skiEndHour}
      eastWindMph={eastWindMph}
      style={style}
    />
  );
}
