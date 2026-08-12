# Aura

Anomaly detection for A&R: find unsigned artists who are breaking out, before the
rest of the industry notices.

Aura maintains a persistent universe of artists, collects cross-platform
engagement signals daily, and surfaces only the handful that cross a dynamic,
cohort-relative threshold — delivered as a weekly research report with contact
information attached.

## Read this first

| Doc | What it is |
|---|---|
| **`PLAN.md`** | **The authoritative build plan.** Decisions, milestones, gates, open questions. All work items live here and nowhere else. |
| `ARCHITECTURE.md` | System shape, boundaries, and deliberate exclusions. |
| `AGENTS.md` | Environment quirks and verification commands. |
| `CHANGELOG.md` | Release history. |

> **There is exactly one TODO list, and it is `PLAN.md`.** Do not add task lists
> to this file, to `ARCHITECTURE.md`, or to code comments. Competing roadmaps are
> how the last iteration ended up with two contradictory signed/unsigned
> classifiers and a dead database table.

## Current state — read before trusting anything

This repo is a **V1 prototype mid-rewrite**. What actually works today:

**Works:**
- Next.js dashboard: priority chart, artist database, profile pages, daily review
- Spotify playlist → deduplicated artist candidates (627 playlists, ~6,800 artists
  collected in the 2026-08 research run; see `archive/research-2026-08/`)
- Copyright (`©`/`℗`) text extraction from Spotify track pages — ~99.99% reliable
- Rules-based scoring and alerts over manually entered metrics

**Does not work / is not built:**
- **Stream velocity.** Spotify exposes a *lifetime cumulative* playcount, not a
  daily number. Nothing currently differences it, nothing persists it to the DB,
  and `DiscoveryTrackSnapshot` has zero writers. Velocity does not exist yet.
- **Signed/unsigned classification is unreliable.** 62% of artists come back
  `REVIEW`; 932 of 954 "unsigned" verdicts rest on a single weak rule ("artist name
  appears in the copyright line") that passes management companies through.
- **TikTok and Instagram.** Manual entry only. No collectors.
- **The tastemaker/A&R follower graph** — the actual differentiator. Not started.
- **Contact discovery.** Table exists, always empty.

`ARCHITECTURE.md` §12 has the full current-vs-target table. `PLAN.md` §6 has the
plan to close each gap.

## Setup

Requires Node 20+ and npm.

```bash
npm install
npm run setup     # prisma generate + db push + seed
npm run dev       # http://localhost:3000
```

On a corporate network with a self-signed root CA, prefix Node commands with
`NODE_OPTIONS="--use-system-ca"`. See `AGENTS.md`.

Spotify credentials go in `.env` (never committed):

```
SPOTIFY_CLIENT_ID="..."
SPOTIFY_CLIENT_SECRET="..."
```

Verify with `npm run test:spotify`. Note that our current dev app is
**restricted**: `/v1/artists/{id}` returns no `followers`, `popularity`, or
`genres`, and `top-tracks` returns 403. Diagnosing this is verification task V1 in
`PLAN.md` §7.

## Commands

```bash
npm run dev                      # dev server
npm run build                    # production build
npm test                         # unit tests (13 currently)
npm run daily                    # recalc scores, generate alerts
npm run seed                     # reset DB with demo data
npm run backup                   # copy dev.db to backups/
npm run import:csv -- leads.csv  # bulk import leads

npm run discover:spotify -- "<playlist-url>"   # collect one playlist
npm run sync:spotify-playlists                 # sync playlist registry
npm run research:spotify-playlists             # signed/unsigned research run → CSV
npm run research:spotify-streams               # playcount research run → CSV
```

⚠️ The two `research:*` commands write CSVs to `archive/`, not to the database,
and their cache never expires — a second run re-emits stale numbers under a fresh
timestamp. Do not use them for time-series analysis. `PLAN.md` M1.5 replaces them.

CSV import columns:
`artist_name, spotify_url, tiktok_url, instagram_url, youtube_url, genre, location, status, notes, source`

## Layout

Current (flat). `PLAN.md` §4 defines the target monorepo layout; M0 does the move.

```
app/          pages + server actions
components/   client components (charts, forms, badges)
lib/          scoring, engine, anomaly, classifiers, Spotify + discovery clients
jobs/         dailyRun.ts
scrapers/     spotify.ts (official API), mock.ts (interface placeholder)
scripts/      research + ops scripts
prisma/       schema.prisma, seed.ts, dev.db
tests/        parser + scoring unit tests
archive/      one-shot research artifacts (not live data)
```

## Scoring

Today: `total = spotify*0.45 + tiktok*0.35 + instagram*0.15 + signal*0.05`, with
absolute thresholds in `lib/constants.ts`.

This is being replaced. Absolute thresholds cannot work across a universe holding
both stadium artists and 900-follower bedroom producers. Scoring v3 is
cohort-relative with multiplicative gates — `PLAN.md` M5.

## Legal and operational notes

Collection targets publicly accessible data. This still breaches platform ToS, so
account and IP termination is treated as an engineering reliability problem
(circuit breakers, account pools, raw payload archive).

Two hard rules, both in `PLAN.md` §9:
- Bot accounts ship in `PUBLIC_ONLY` mode. Using bot follows to reach content
  behind a privacy setting requires written founder sign-off and counsel review.
- No autonomous outreach. The system drafts messages; a human sends them.

Never commit credentials. `.env` is gitignored.
