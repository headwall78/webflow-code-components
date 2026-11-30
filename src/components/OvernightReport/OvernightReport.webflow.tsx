import { declareComponent } from "@webflow/react";
import { props } from "@webflow/data-types";
import { OvernightReport } from "./OvernightReport";

export default declareComponent(OvernightReport, {
  name: "Overnight Report",
  description: "Palisades Tahoe overnight snow, crest temperatures and wind from live weather stations",
  group: "Ski Conditions",
  props: {
    // The token lives in Webflow, not in the code, so the public GitHub repo
    // never contains it and it can be swapped without redeploying.
    token: props.Text({ name: "Synoptic public token", defaultValue: "" }),
    title: props.Text({ name: "Title", defaultValue: "Overnight" }),
    freezingPoint: props.Number({ name: "Freezing point (°F)", defaultValue: 32, min: 20, max: 40, decimals: 0 }),
    liftCloseHour: props.Number({ name: "Lifts close (hour, 0–23)", defaultValue: 16, min: 0, max: 23, decimals: 0 }),
    nightStartHour: props.Number({ name: "Night starts (hour, 0–23)", defaultValue: 18, min: 0, max: 23, decimals: 0 }),
    nightEndHour: props.Number({ name: "Night ends (hour, 0–23)", defaultValue: 8, min: 0, max: 23, decimals: 0 }),
    refreshMinutes: props.Number({ name: "Refresh every (minutes)", defaultValue: 5, min: 2, max: 60, decimals: 0 }),
    backgroundOpacity: props.Number({ name: "Background opacity (%)", defaultValue: 30, min: 0, max: 100, decimals: 0 }),
    cardOpacity: props.Number({ name: "Card opacity (%)", defaultValue: 35, min: 0, max: 100, decimals: 0 }),
    glassBlur: props.Number({ name: "Glass blur (px)", defaultValue: 12, min: 0, max: 40, decimals: 0 }),
  },
  options: {
    // Headings pick up the site's h2/h3 typography.
    applyTagSelectors: true,
  },
});
