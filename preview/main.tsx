// Local preview of every code component, used by `npm run preview` and the
// Playwright check. Not part of the Webflow bundle.
//
// By default the weather APIs are answered with fake data (test/fixtures.ts),
// so the page looks the same every time and needs no token. Add ?live to the
// URL to use the real NWS forecast instead.
//
// Note: Webflow renders each component inside a Shadow DOM; this page doesn't,
// so the final check for style isolation is still the Webflow Designer.

import * as React from "react";
import { createRoot } from "react-dom/client";
import { fakeFetch } from "../test/fixtures";
import { HourlyForecast } from "../src/components/HourlyForecast/HourlyForecast";
import { OvernightReport } from "../src/components/OvernightReport/OvernightReport";
import { Tag } from "../src/components/Tag/Tag";

const live = new URLSearchParams(location.search).has("live");
if (!live) window.fetch = fakeFetch();

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={`Preview: ${label}`}>
      <p className="preview-label">{label}</p>
      {children}
    </section>
  );
}

function Preview() {
  return (
    <main>
      <Section label="Tag">
        <div className="preview-row">
          <Tag label="Haunted" variant="Light" />
          <Tag label="Haunted" variant="Dark" />
          <Tag label="Haunted" variant="Outline" />
        </div>
      </Section>
      <Section label="HourlyForecast">
        <HourlyForecast />
      </Section>
      <Section label="OvernightReport">
        <OvernightReport token={live ? "" : "preview-token"} />
      </Section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Preview />
  </React.StrictMode>,
);
