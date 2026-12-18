import * as React from "react";
import "./OvernightReport.css";
import { OvernightView } from "./OvernightView";
import { type StationSeries, fetchStations } from "./overnight";

export interface OvernightReportProps {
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

interface StationsState {
  data: Record<string, StationSeries> | null;
  fetchedAt: number | null;
  error: string | null;
  loading: boolean;
}

/**
 * Fetches every station (in parallel, from public APIs that need no key).
 * Timer, tab-visibility and manual refreshes all go through the same guarded
 * load. A failed refresh keeps the last good data, and a station missing from
 * one refresh keeps its previous readings.
 */
function useStations(refreshMinutes: number) {
  const [state, setState] = React.useState<StationsState>({
    data: null,
    fetchedAt: null,
    error: null,
    loading: true,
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
        const fresh = await fetchStations(controller.signal);
        if (cancelled) return;
        setState((s) => ({ data: { ...s.data, ...fresh }, fetchedAt: Date.now(), error: null, loading: false }));
      } catch (err) {
        if (!cancelled && (err as Error).name !== "AbortError") {
          setState((s) => ({ ...s, error: (err as Error).message, loading: false }));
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
  }, [refreshMinutes]);

  const refresh = React.useCallback(() => loadRef.current(), []);
  return { ...state, refresh };
}

export function OvernightReport({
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
  const state = useStations(refreshMinutes);
  const fraction = (pct: number) => Math.min(100, Math.max(0, pct)) / 100;
  const surface = {
    "--ovr-bg-alpha": fraction(backgroundOpacity),
    "--ovr-card-alpha": fraction(cardOpacity),
    "--ovr-blur": `${Math.max(0, glassBlur)}px`,
  } as React.CSSProperties;

  if (!state.data || state.fetchedAt === null) {
    return (
      <section className="ovr ovr--message" role={state.error ? "alert" : undefined} aria-busy={state.loading} style={surface}>
        <p>{state.error ? `Station data unavailable: ${state.error}` : "Reading the stations…"}</p>
      </section>
    );
  }

  return (
    <OvernightView
      data={state.data}
      fetchedAt={state.fetchedAt}
      loading={state.loading}
      error={state.error}
      onRefresh={state.refresh}
      title={title}
      freezingPoint={freezingPoint}
      nightStartHour={nightStartHour}
      nightEndHour={nightEndHour}
      liftCloseHour={liftCloseHour}
      style={surface}
    />
  );
}
