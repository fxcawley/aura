# Aura A&R Research Tool — System Architecture

This doc is a working draft. It captures how the pieces fit together today and
where we expect to take them as the data situation (Spotify/TikTok/IG scraping)
sorts itself out.

## Purpose

A local-first A&R dashboard that helps a small team:

1. Ingest artist leads from anywhere (manual entry, CSV, future scrapers).
2. Collect daily metrics per platform.
3. Score and rank artists transparently.
4. Surface anomalies / breakout candidates before they are obvious.
5. Track outreach, notes, and research summaries.

## Core Principles

- **Local-first, but cloud-ready.** SQLite now, Postgres/Supabase later. Prisma
  makes the swap trivial.
- **Data-source agnostic.** The app does not care whether Spotify data comes from
  the official API, a scraping service, or a CSV. All sources implement the same
  small interface and write the same DB rows.
- **Transparent scoring.** Every score has a human-readable explanation. No black
  boxes in V1.
- **Extensible anomaly detection.** Start with simple stats (median baselines,
  z-scores, percentage jumps). Harder models plug in behind the same API.

## Stack

- **Frontend:** Next.js 15 App Router, React 19, Server Actions, Tailwind CSS.
- **Charts:** Recharts.
- **Backend/CRUD:** Server Actions in `app/actions.ts` — no separate REST layer.
- **Database:** Prisma + SQLite (cloud migration later).
- **Jobs:** `tsx` scripts (daily job, seed, backup, imports).
- **Data sources:** `scrapers/*.ts` — today `spotify.ts` (official API) and
  `mock.ts` (placeholder interface for future TikTok/IG scrapers).

## Components

```
┌─────────────────────────────────────────────────────────────┐
│                        Next.js App                          │
│  / (Priority Chart)  /artists  /artists/[id]  /daily-review │
└────────────────────┬────────────────────────────────────────┘
                     │ Server Actions (app/actions.ts)
                     ▼
┌─────────────────────────────────────────────────────────────┐
│                         Engine                              │
│  lib/engine.ts  →  recalcArtist / recalcAll                 │
│  lib/scoring.ts →  platform sub-scores + total              │
│  lib/anomaly.ts →  breakout / statistical anomaly detection │
└────────────────────┬────────────────────────────────────────┘
                     │
        ┌────────────┼────────────┐
        ▼            ▼            ▼
   Prisma/DB    Jobs/dailyRun.ts   Scrapers
```

### Scrapers / data-source interface

A source returns platform metrics in this shape (from `scrapers/mock.ts`):

```ts
interface ScrapedArtistMetrics {
  platform: "SPOTIFY" | "TIKTOK" | "INSTAGRAM";
  followers?: number;
  monthlyListeners?: number;
  totalLikes?: number;
  totalViews?: number;
  avgRecentPostViews?: number;
  avgRecentPostLikes?: number;
  ugcCreates?: number;
  catalogStreams?: number;
}
```

The separate TikTok/Instagram data tool should produce the same shape. Once it
does, the app needs zero changes.

### Scoring

`lib/scoring.ts` computes four sub-scores (0-100) and blends them:

```
total = spotify*0.45 + tiktok*0.35 + instagram*0.15 + signal*0.05
```

Each sub-score is rules-based and produces a human-readable list of reasons.
Thresholds live in `lib/constants.ts`.

### Anomaly Detection

`lib/anomaly.ts` runs independently of the headline score. It compares an
artist's latest numbers to their own recent median baseline and flags:

- Total-score acceleration (large jump vs recent median + z-score).
- Per-platform metric explosions (followers, likes, views, UGC creates, streams).
- Track-level stream spikes.

A composite `score` (0-100) is returned. If it crosses the threshold, the engine
creates a `BREAKOUT_CANDIDATE` alert. The idea is to catch platform-native
momentum (e.g., a TikTok sound blowing up) before it has fully translated into a
high aggregate score.

The implementation is intentionally simple. Future versions can swap in:

- Cohort percentiles ("this artist's TikTok velocity is in the 95th percentile
  of all monitored artists").
- Changepoint detection (Bayesian/PELT) for follower curves.
- ARIMA/Prophet forecasting and residual-based anomaly scores.
- Multi-variate clustering to find "looks like past breakouts".

## Data Flow

1. A lead is added manually, by CSV, or by a future scraper.
2. `Artist`, `ArtistLink`, and optional `MetricSnapshot` rows are created.
3. The user (or `jobs/dailyRun.ts`) triggers scoring.
4. `recalcArtist` pulls today's and yesterday's snapshots, computes scores,
   persists a `DailyScore`, updates the artist, and generates alerts.
5. `detectBreakout` runs over the last 14 days of data and may add a
   `BREAKOUT_CANDIDATE` alert.
6. The dashboard displays the priority chart, alerts, and newest leads.

## Database Model (key tables)

- `Artist` — core profile, status, unsigned status, priority score, Spotify
  popularity, last refresh timestamp.
- `ArtistLink` — platform URLs/handles.
- `MetricSnapshot` — one row per artist, per platform, per UTC day.
- `Track` / `TrackSnapshot` — songs and daily stream counts.
- `DailyScore` — daily score breakdown with explanation.
- `Alert` — generated by the engine for humans to review.
- `Signal` / `Note` / `Contact` — qualitative research data.

## Jobs

- `npm run daily` — refresh all data sources, recalc all scores, mark stale artists.
- `npm run seed` — reset local DB with demo artists and a week of history.
- `npm run backup` — copy `prisma/dev.db` into `backups/`.
- `npm run import:csv` — bulk load leads from CSV.

## Stats Tests / Breakout Criteria (V1)

The `BREAKOUT_CANDIDATE` alert fires when the composite anomaly score is >= 70.
Contributing signals:

| Signal | Threshold | Weight |
|--------|-----------|--------|
| Total score jump | +20% vs recent median and >= 50 | 30 |
| Total score z-score | >= 1.5 and score >= 40 | 20 |
| Spotify monthly listeners/catalog streams | +50% vs median, absolute gain >= thresholds | 25 |
| TikTok followers/likes/views/UGC creates | +50% vs median, absolute gain >= thresholds | 25 |
| Instagram followers/reel views | +50% vs median, absolute gain >= thresholds | 25 |
| Track streams | +100% vs median, >= 10,000 streams | 30 |

These thresholds are starting points. After a week of real data, tune them in
`lib/anomaly.ts` and `lib/scoring.ts`.

## Known Constraints & Future Phases

### Now

- Official Spotify API is restricted for the current app; the client degrades
  gracefully and the platform works with manual entry + CSV.
- TikTok/Instagram data is manual or mock until a dedicated scraping tool is built.
- SQLite is single-user and local.

### Next

1. **Data-source bridge.** A small standalone service (or set of scripts) that
   scrapes TikTok/IG/YouTube and writes `ScrapedArtistMetrics` into the same
   database or a shared queue.
2. **Cloud + auth.** Move to Postgres/Supabase, add user accounts so the team
   can share one DB.
3. **Notifications.** Daily email/slack digest of new alerts and priority-chart
   changes.
4. **Calendar view.** Re-render the Priority Chart for any historical day using
   `DailyScore`.
5. **AI helpers.** Generate artist backstory, explain growth drivers, and suggest
   next actions from the collected signals.
6. **Audio parser + SAE disentanglement.** Parse artist audio into an embedding
   space and train a Sparse Autoencoder (SAE) to isolate controllable musical
   factors (structure, timbre, etc.). Evaluate using informativeness,
   equivariance, invariance, and disentanglement probes (see UPF paper).

## Audio Understanding Module (SAE)

A future component that ingests artist audio (e.g., Spotify 30s previews, uploaded
files, or YouTube audio) and produces:

1. **Track embeddings** from a pre-trained music audio model (e.g., a structure–
   timbre disentangled autoencoder, CLAP, or Jukebox-style model).
2. **Sparse, interpretable features** via a Sparse Autoencoder (SAE) trained on
   those embeddings, exposing musical concepts such as genre, instrumentation,
   tempo, and timbre.
3. **Evaluation probes** for informativeness, equivariance, invariance, and
   disentanglement, following the UPF paper framework.
4. **A&R-facing outputs:** "sounds like" similarity search, sonic fingerprint
   comparisons, and controllable audio generation for A&R pitching.

This is a GPU-heavy R&D module and should live in a separate service that writes
results back into the main `Track` / `AudioEmbedding` tables via the same queue
or API used by other scrapers.

## Extending the System

- Add a new platform: implement the scraper, add the platform string to
  `PLATFORM`, and the engine will score it automatically if the metrics are
  present.
- Add a new alert: add the type to `ALERT_TYPE`, emit it from `engine.ts`.
- Add a new anomaly model: implement it in `lib/anomaly.ts` and return a score +
  reasons. `engine.ts` turns it into an alert.
