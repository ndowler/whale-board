# Salish Sea Whale Board

A wall-mountable, always-on ambient display showing which whales are in the
Salish Sea right now. It polls the [Acartia Data Cooperative](https://acartia.io)'s
public sightings feed every few minutes and renders each sighting as an
illustrated species mark on a stylized dark map of Puget Sound — at the place
it was seen. Fresh sightings glow bright and animate in; older ones fade and
shrink toward the edge of the freshness window. Quiet water is a designed
state, not an error.

![The Whale Board showing orca tracks across Puget Sound, with arrows for direction and a species guide on the right.](docs/screenshots/after-tracks-desktop.png)

*Sample view from the tracks scenario.* Follow a line toward its arrowhead to find the most recent report. Each dot behind it marks an earlier sighting. The glow reflects uncertainty about where the animal was seen.

[Compare the old markers](docs/screenshots/before-stacked-desktop.png) · [Inspect a group](docs/screenshots/after-tracks-popover.png) · [See the phone layout](docs/screenshots/after-tracks-mobile.png)

### Try a day on the water

Run the development server below, then append `?scenario=tracks` to the local URL. Select a whale to see which reports belong together. Try `?demo=1&poll=10` to see new sample sightings arrive, or `?scenario=live` to replay a crowded day from the saved data. These examples use fixture mode.

The board runs in the browser and rebuilds its view from each fresh poll.

## Running it

```sh
npm install
npm run dev        # fixture mode: committed sample data, timestamps kept fresh
npm run build      # production build (dist/) — live mode, polls acartia.io
npm test           # unit + smoke tests
```

- **Live mode** (production builds) fetches
  `https://acartia.io/api/v1/sightings/current` directly from the browser —
  the endpoint is keyless and CORS-open, so no proxy or server is needed.
  Force it in dev with `VITE_DATA_MODE=live npm run dev`.
- **Fixture mode** (dev default) serves `src/data/fixtures/acartia-current.json`
  with timestamps shifted so the board is always alive. Swap in a real
  capture any time:

  ```sh
  curl https://acartia.io/api/v1/sightings/current > src/data/fixtures/acartia-current.json
  ```

### URL switches

| Param | Effect |
| --- | --- |
| `?demo=1` | (fixture mode) injects a synthetic fresh sighting on each later poll — previews the arrival animation and chime |
| `?scenario=live` | (fixture mode) a real 256-sighting capture from 2026-11-23 — the crowded-board regression case |
| `?scenario=tracks` | (fixture mode) serve a Central Sound day of repeat J/K/Biggs reports to preview group tracks |
| `?poll=30` | poll every 30 seconds instead of 3 minutes (min 5s) |

### Group tracks

Repeat reports of the *same identified group* are drawn as one movement track
instead of a pile of sprites: a smoothed path fading old → new, dots at earlier
report positions, chevrons showing direction, and a single sprite at the newest
position facing the way they travelled. Tapping the path or the sprite opens a
group summary (pods, sightings/reports, first/last seen, stated heading,
distance). Logic is pure and unit-tested in `src/data/tracks.ts`.

Linking is deliberately conservative — a missed link just leaves two plain
markers, a wrong one draws a false migration:

1. same base species (orca ecotypes share a base) and no conflicting ecotype;
2. identical, non-empty set of explicit IDs (pods `J`/`K`/`L`/`T46B` plus
   catalog IDs). Ecotype alone or an ID-less report never links; "J and K
   pods" is its own identity and is never chained into a "J" track;
3. plausible motion from the track's last point: gap <= 12 h and
   distance <= 1.5 km + 25 km/h x gap, otherwise a new track starts;
4. a track needs >= 2 points.

Heading comes from the path (last hop >= 0.4 km); a heading stated in comments
("northbound", "NB", "headed west", "traveling southeast") is shown in the
popover and used when the path alone gives no direction. Sightings that don't
link stay individual markers, nudged apart (`src/map/declutter.ts`) when they
would overlap — never more than ~1.25 sprite widths from the reported position,
never from water onto land; when there's no room, crowded singles fold into one
sprite with a count badge. Sprites shrink on narrow screens. Preview with `?scenario=tracks` in dev (fixture
`acartia-tracks.json`). Before/after: `docs/screenshots/`.

### Kiosk / ambient mode

The ⛶ button enters fullscreen: controls fade away, the cursor hides after
5 s, a screen wake lock keeps the display on, and the app reloads itself at
4 am daily as a memory backstop for unattended runs. Polling survives network
blips (backoff ladder, catch-up poll on reconnect) and the last-good view is
never torn down — a small "reconnecting" badge appears instead.

## Deploying (Cloudflare)

The board is a static SPA. `wrangler.jsonc` in the repo root declares a
static-assets Worker — no `main` entrypoint, no server code in the request
path — so Cloudflare serves `dist/` straight from the edge:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Assets directory | `dist` (from `wrangler.jsonc`) |
| Node version | pinned via `.node-version` (22) |

```sh
# one-off deploy from the CLI (or import the repo in the Cloudflare dashboard)
npm run deploy
```

- No environment variables are required: production builds default to live
  mode and poll the keyless `/current` endpoint directly from the browser.
- **Optional backfill proxy**: deploy `workers/acartia-proxy` (holds the
  Acartia token, see its README), set its `ALLOWED_ORIGINS` to the board's
  origin, then set
  `VITE_PROXY_URL=https://acartia-proxy.<account>.workers.dev/sightings` as a
  *build* environment variable and redeploy.
- Cache headers ship via `public/_headers` (immutable hashed assets, always
  revalidated shell). No `_redirects` needed — single route, no client router.
- Cloudflare Pages works too, with build output directory `dist`.

Full step-by-step walkthrough — Workers Builds, CLI, and Pages, plus the
optional proxy, custom domains, and troubleshooting:
[`docs/DEPLOY.md`](docs/DEPLOY.md).

## How it works

```
acartia /current ──poll──▶ normalize ──merge──▶ in-memory store ──▶ d3-geo map + rail
                  3 min      coerce/filter        7d rolling         SVG, CSS motion
```

- **Normalization** (`src/data/normalize.ts`) is the heart: the feed mixes
  strings and numbers for coordinates/counts, uses naive UTC timestamps
  (parsed with `Date.UTC`, never `new Date(string)`), and drifts on species
  labels (`Gray` vs `Gray Whale`). Ecotype, pod (T-numbers, J/K/L), and
  individual IDs (BCX…, CRC…) are parsed best-effort from free-text comments;
  everything degrades gracefully to species-only.
- **Regions** are derived point-in-polygon from coarse hand-drawn zones
  (`src/assets/zones/`) — the feed has no place names.
- **The map** is d3-geo (conic conformal) over a bundled TopoJSON coastline —
  no tiles, no tokens, fully offline. Rebuild it with `npm run coastline`
  (downloads OSM-derived land polygons, clips + simplifies via mapshaper).
- **Positions render as soft glows** sized to real observation error (>1 km).
  The board never implies GPS precision.
- **Species art** (`src/assets/species/SpeciesSprite.tsx`) is an original
  hand-authored SVG silhouette set — one visual language, no third-party
  assets. `Unspecified` is a first-class category with its own mark.

## Data, attribution & licenses

- **Code**: [MIT](LICENSE). The license does not cover the sightings or
  coastline data below, which keep their own terms.
- **Sightings**: Acartia Data Cooperative — Orca Network via Conserve.io and
  partners. The data is contributor-owned with an attribution norm (not a
  blanket CC license). This project displays it **non-commercially with
  persistent attribution**; contact Acartia / Orca Network before any public
  or commercial use.
- **Coastline**: © OpenStreetMap contributors (ODbL), via the
  [geo-maps](https://github.com/simonepri/geo-maps) project (MIT).
- **Illustrations**: original to this repository.
- **Not a safety tool.** This board is an ambient display. It is not a
  mariner alert system, not WRAS, and not a navigation aid.
