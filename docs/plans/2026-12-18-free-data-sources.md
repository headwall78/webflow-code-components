# Overnight Report: free data sources

**Goal:** the Overnight Report works again without Synoptic, using public data that needs no key or account.

## Why

Synoptic's 14-day trial ended about 12 Dec 2026, and every request now returns 403. Their free Open Access tier is for .edu research and coursework, and it isn't clear that a public portfolio page qualifies. Public government feeds remove both the dependency and the credential.

## Approach

| Data | Source | Notes |
|---|---|---|
| Temperature and wind: SIBSV, SCTAM, OVBOW, RHBAM, SUMAM | NWS `api.weather.gov/stations/{id}/observations?start=…` | One request per station, run in parallel. Units arrive as °C and km/h, so they are converted to °F and mph. Readings that failed NWS quality control are dropped. |
| Gold Coast snow depth and precipitation | USDA NRCS AWDB, SNOTEL `784:CA:SNTL`, hourly `SNWD` and `PREC` | Times are in Pacific Standard Time all year. `PREC` is a running gauge total that drifts between neighbouring tenths for hours on dry days. Precipitation is therefore the change between the two ends of a period, each end smoothed by a median, not a sum of rises. A change of 0.1″ or less counts as drift; the live check showed "0.1″ water" in a dry week before this rule was added. |
| Base precipitation (OVBOW, RHBAM) | None | NWS doesn't carry the field for these stations, while Truckee airport (KTRK) does carry it, so it isn't just a dry week. The base tiles drop out. |

Both APIs send `Access-Control-Allow-Origin: *`, so the component still fetches straight from the browser. If one station fails, the others still show, and the failed station keeps its last good data.

## Steps

1. Tests first for the new parsers: NWS unit conversion and quality control, AWDB time zone, precipitation as a net change.
2. `overnight.ts`: the new parsers, URLs and `fetchStations`, with all Synoptic code removed.
3. `OvernightReport.tsx`: drop the token prop and the empty-token state, and use `fetchStations`.
4. `OvernightView.tsx`: the Gold Coast tile gets a fourth total, "Water", and the precipitation-only tile layout is removed.
5. Fixtures, the preview page, the SSR test and the README.

## Checks

`npm run check` (typecheck, Vitest, Playwright and bundle), the desktop and mobile screenshots, and a live run of the preview with `?live`.
