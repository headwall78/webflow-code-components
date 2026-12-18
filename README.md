# Palisades Conditions Report

[![CI](https://github.com/headwall78/webflow-code-components/actions/workflows/ci.yml/badge.svg)](https://github.com/headwall78/webflow-code-components/actions/workflows/ci.yml)

A live morning report for Palisades Tahoe — overnight snow and precipitation, temperature, wind and an hourly forecast — built as React **Webflow code components** and shipped to a production Webflow site.

**[Live: headwall.io/conditions](https://headwall.io/conditions)**

![The Overnight Report and Hourly Forecast components on the live page](docs/conditions-report.png)

## What it does

Two components, placed on a Webflow page and configured in the Designer:

**Overnight Report**
- New snow at the upper mountain (Gold Coast SNOTEL snow-depth sensor), since lifts closed, 24 h and 48 h, with snow depth and melted precipitation from the same site.
- An overnight temperature line chart with a station switcher (Sierra Crest, Scott Peak, Olympic Valley base), hours at or below freezing, and the low point.
- Inversion detection (base colder than the crest), plus crest and Ward Peak wind.

**Hourly Forecast**
- 24 hours of NWS forecast for the Olympic Valley and Alpine grid cells in a scroll-snap strip.
- Per-hour snow, gusts, wind direction and snow level.
- Alerts for east wind (which changes where the mountain skis well) and rain at the base (snow level above base elevation).

Both refresh on an interval, when the tab becomes visible again, and on demand.

## Architecture

There is no backend. Each component fetches public weather APIs directly from the browser, runs the data through pure functions, and hands the result to a presentational view.

```mermaid
flowchart LR
  subgraph Sources
    O["NWS observations<br/>5 stations"]
    A["USDA AWDB<br/>Gold Coast SNOTEL"]
    N["NWS API<br/>hourly + raw grid<br/>per side"]
  end
  O --> P1["fetchStations<br/>overnight.ts"]
  A --> P1
  N --> P2["fetchForecast<br/>forecast.ts"]
  P1 --> V1["OvernightView<br/>TempChart"]
  P2 --> V2["ForecastView"]
  V1 --> W["Webflow page<br/>(code components)"]
  V2 --> W
```

### Data sources

| Source | Used for | Notes |
|---|---|---|
| [NWS observations](https://www.weather.gov/documentation/services-web-api) | Air temperature and wind from SIBSV (Sierra Crest), SCTAM (Scott Peak), OVBOW (Olympic Valley base), RHBAM (Alpine base), SUMAM (Ward Peak) | `/stations/{id}/observations`, one request per station in parallel. Arrives in °C and km/h; converted to °F and mph, and readings that failed NWS quality control are dropped. No key required. |
| [USDA NRCS AWDB](https://wcc.sc.egov.usda.gov/awdbRestApi/swagger-ui/index.html) | Hourly snow depth and precipitation gauge at the Gold Coast SNOTEL (`784:CA:SNTL`) | Times are Pacific Standard Time all year, with no offset in the string. No key required. |
| [NWS API](https://www.weather.gov/documentation/services-web-api) | Hourly forecast per side (`STO/89,87`, `REV/27,93`) | Two requests per side: `/forecast/hourly` for summaries, and the raw gridpoint data for gusts, wind direction, snowfall amount and snow level. No key required. |

### Layout

```
src/
├── components/
│   ├── OvernightReport/
│   │   ├── overnight.ts            # stations, fetching, parsing, snowfall/precip/freezing maths (no React)
│   │   ├── OvernightReport.tsx     # container: refresh, error and loading states
│   │   ├── OvernightView.tsx       # presentational: renders from data alone
│   │   ├── TempChart.tsx           # SVG line chart
│   │   ├── OvernightReport.css
│   │   └── OvernightReport.webflow.tsx   # Designer props
│   └── HourlyForecast/             # same structure
├── lib/time.ts                     # shared time and wind helpers
.github/workflows/                  # CI and deploy
docs/                               # README assets
```

Each component keeps data logic (`overnight.ts`, `forecast.ts`) free of React and splits the container from the view, so the view can be rendered from fixture or live data without a browser session.

## Key decisions

### Code component, not a custom-code embed

An embed is a pasted blob of HTML and script living in the Designer: unreviewed, unversioned, written against the page's global scope, and opaque to anyone editing the page. A code component is ordinary application code that Webflow hosts as a library:

- **Isolation.** Components render in Shadow DOM, so the page's CSS can't break them and theirs can't leak out. An embed shares the global scope with every other script and style rule on the site.
- **A typed interface for designers.** Title, refresh interval, thresholds, opacity and blur are declared props, edited in the Designer's settings panel. Changing the freezing point or lift-closing hour doesn't need a deploy or a developer.
- **A normal engineering workflow.** TypeScript, React, pull requests, CI, and a versioned library that deploys on merge. The same component can be reused across pages and sites in the workspace.

The trade-off is that isolation cuts both ways, which shaped two later decisions below.

### Design inherited from the site through Webflow Variables

Shadow DOM seals off site styles, but CSS custom properties still inherit across the boundary. The site's *Body font* Webflow Variable is exposed as `--body-font`, and the components read it:

```css
font-family: var(--body-font, inherit);
```

Change the typeface in the Webflow Variables panel and both components follow, with no code change and no redeploy; if the variable is absent they fall back to inheriting. Headings opt in to the site's own `h2`/`h3` styles via `applyTagSelectors`, so they match the rest of the page.

Colours are deliberately *not* taken from the site: they're a small token set inside each component where every colour carries one meaning (cold/frozen, thaw, new snow, act-on-it). The surfaces are translucent glass, with opacity and blur exposed as props so the card background can be matched to the page background in the Designer.

### Public data with no credentials

The first version read every station from one Synoptic request, using a browser-safe token restricted to the site's origins. When the account's trial ended, every request returned 403 and the report stopped updating. The same stations are republished by the NWS observations API, and the Gold Coast snow sensor by the USDA's AWDB service, both public, keyless and open to browser requests (`Access-Control-Allow-Origin: *`).

Switching removed the vendor dependency and the only credential the components had, at the cost of the two base stations' precipitation gauges, which neither public feed carries. Everything is still fetched client-side, with no backend.

### Every station in one component, because components are isolated

Every code component is its own React root, so two components can't share state or a request. All stations that feed the Overnight Report are fetched by that one component, in parallel. A station that fails is left out rather than failing the report, and keeps its last good readings until it comes back.

### Treat the data as unreliable

Public weather stations fail in specific ways, and each one is handled rather than displayed:

- **Snow depth jitters by about an inch**, so snowfall is the difference between medians of readings around each end of the window, rounded to whole inches.
- **Only Gold Coast has a snow-depth sensor.** Other stations get no snow tile rather than a snow figure guessed from precipitation.
- **The precipitation gauge drifts.** Gold Coast's running total moves between neighbouring tenths of an inch for hours with nothing falling. Precipitation is the rise between medians at each end of the window, and a rise of 0.1″ or less is treated as drift.
- **A missing sensor is not zero.** Missing data returns `null` and the tile is omitted, rather than showing a dry night.
- **Stuck instruments.** A wind direction that reads exactly 0° on every recent reading is treated as a failed vane and dropped, so the UI never shows a confident but invented direction.
- **Gaps** longer than 45 minutes break the chart line rather than drawing across missing hours.
- **A failed refresh keeps the last good data** and says so, instead of blanking the page.
- **Time is Pacific wall-clock time**, encoded consistently, so "6 PM to 8 AM" and "since lifts closed at 4 PM" mean the same thing wherever the page is opened.

### Responsive to the component's width, not the screen's

The Overnight Report's layout uses a CSS container query on the component itself. It stacks to a single column whenever it's rendered in a narrow container — a phone, or a sidebar column on desktop — which a viewport media query would miss. Touch devices get 44 px tap targets.

### Deployment as part of the repo

Pull requests run a typecheck and a full bundle. A merge to `main` shares a new library version with `webflow devlink import`, using a repository secret, serialised by a concurrency group so two deploys never overlap. The site then has to be updated to that version and published (see Development).

## Development

Requires Node ≥ 22.13 (see `.nvmrc`).

```bash
npm ci
npm run typecheck      # tsc --noEmit
npm run bundle         # build the library locally, as CI does
npm run deploy         # upload to the Webflow workspace (interactive login)
```

Components are tested by deploying and using them in the Designer; the presentational views can also be rendered with `react-dom/server` against live data for a quick visual check. Releasing is two steps. A deploy shares a new version of the library to the workspace, but each site keeps the version it has installed until that site is updated (Designer → Libraries → Update), so one library can serve several sites without an update reaching them unreviewed. Publishing the site alone doesn't pick up a new version. A newly added component must be dragged onto a page once.

Both components need no configuration beyond adding them to a page; all their settings are optional.

## Known limitations and next steps

- Snow depth and precipitation exist only at the Gold Coast station. The base stations have precipitation gauges, but their data isn't in either public feed.
- NWS forecasts are for roughly 2.5 km grid cells, so they smooth over local terrain.
- Planned: a mountain-ops feed (posts from the resort's X account) behind a small serverless proxy, because the X API needs a secret bearer token and doesn't allow browser requests. Lift status is pending licensed access to the resort's lift-status data.
