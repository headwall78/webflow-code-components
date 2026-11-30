import { declareComponent } from "@webflow/react";
import { props } from "@webflow/data-types";
import { HourlyForecast } from "./HourlyForecast";

export default declareComponent(HourlyForecast, {
  name: "Hourly Forecast",
  description: "NWS hourly forecast for Olympic Valley and Alpine, with east-wind and rain-at-base alerts",
  group: "Ski Conditions",
  props: {
    title: props.Text({ name: "Title", defaultValue: "Hourly forecast" }),
    defaultSide: props.Variant({
      name: "Default side",
      options: ["Olympic Valley", "Alpine"],
      defaultValue: "Olympic Valley",
    }),
    hoursShown: props.Number({ name: "Hours shown", defaultValue: 24, min: 6, max: 72, decimals: 0 }),
    skiStartHour: props.Number({ name: "Ski day starts (hour, 0–23)", defaultValue: 8, min: 0, max: 23, decimals: 0 }),
    skiEndHour: props.Number({ name: "Ski day ends (hour, 0–23)", defaultValue: 16, min: 1, max: 24, decimals: 0 }),
    eastWindMph: props.Number({ name: "East-wind alert (mph)", defaultValue: 15, min: 5, max: 60, decimals: 0 }),
    refreshMinutes: props.Number({ name: "Refresh every (minutes)", defaultValue: 30, min: 5, max: 120, decimals: 0 }),
    backgroundOpacity: props.Number({ name: "Background opacity (%)", defaultValue: 30, min: 0, max: 100, decimals: 0 }),
    cardOpacity: props.Number({ name: "Card opacity (%)", defaultValue: 35, min: 0, max: 100, decimals: 0 }),
    glassBlur: props.Number({ name: "Glass blur (px)", defaultValue: 12, min: 0, max: 40, decimals: 0 }),
  },
  options: {
    applyTagSelectors: true,
  },
});
