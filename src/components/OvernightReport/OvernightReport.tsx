import * as React from "react";
import "./OvernightReport.css";
import { OvernightView } from "./OvernightView";
import { type StationSeries, type SynopticResponse, parseSynoptic, synopticUrl } from "./overnight";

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
