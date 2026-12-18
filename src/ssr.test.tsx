// @vitest-environment node
//
// Webflow renders code components on the server first (SSR), where there is no
// `window` or `document`. This file runs without a browser environment, so if
// any component touches browser APIs during render, these tests fail here
// instead of breaking the published site.

import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { awdb, nwsGrid, nwsHourly, nwsObservations } from "../test/fixtures";
import { ForecastView } from "./components/HourlyForecast/ForecastView";
import { HourlyForecast } from "./components/HourlyForecast/HourlyForecast";
import { combine } from "./components/HourlyForecast/forecast";
import { OvernightReport } from "./components/OvernightReport/OvernightReport";
import { OvernightView } from "./components/OvernightReport/OvernightView";
import { STATIONS, parseAwdb, parseNwsObservations } from "./components/OvernightReport/overnight";
import { Tag } from "./components/Tag/Tag";
import { toWall } from "./lib/time";

describe("server rendering", () => {
  it("confirms this file really has no browser globals", () => {
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");
  });

  it("renders Tag", () => {
    expect(renderToString(<Tag label="Haunted" variant="Dark" />)).toContain("Haunted");
  });

  it("renders HourlyForecast in its loading state", () => {
    expect(renderToString(<HourlyForecast />)).toContain("Loading the forecast…");
  });

  it("renders OvernightReport in its loading state", () => {
    expect(renderToString(<OvernightReport />)).toContain("Reading the stations…");
  });

  it("renders the full forecast view with data", () => {
    const now = Date.now();
    const hourly = nwsHourly(now).properties;
    const forecast = combine(hourly.periods, nwsGrid(now).properties, Date.parse(hourly.updateTime));
    const html = renderToString(
      <ForecastView
        forecast={forecast}
        side="Olympic Valley"
        onSide={() => {}}
        nowWall={toWall(now)}
        loading={false}
        error={null}
        onRefresh={() => {}}
        title="Hourly forecast"
        hoursShown={24}
        skiStartHour={8}
        skiEndHour={16}
        eastWindMph={15}
      />,
    );
    expect(html).toContain("Hourly forecast");
  });

  it("renders the full overnight view with data", () => {
    const now = Date.now();
    const html = renderToString(
      <OvernightView
        data={{
          ...Object.fromEntries(
            Object.values(STATIONS).map((st) => [st.id, parseNwsObservations(nwsObservations(st.id, now))]),
          ),
          [STATIONS.ovUpper.id]: parseAwdb(awdb(now)),
        }}
        fetchedAt={now}
        loading={false}
        error={null}
        onRefresh={() => {}}
        title="Overnight"
        freezingPoint={32}
        nightStartHour={18}
        nightEndHour={8}
        liftCloseHour={16}
      />,
    );
    expect(html).toContain("New snow &amp; precipitation");
  });
});
