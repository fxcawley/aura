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

Requires Node 20+, Corepack, and Docker Desktop. Configure `DATABASE_URL` from
`.env.example` before running database commands.

```bash
corepack pnpm install
corepack pnpm db:up
corepack pnpm db:migrate
corepack pnpm prisma:generate
corepack pnpm seed
corepack pnpm dev     # http://localhost:3000
```

On a corporate network with a self-signed root CA, prefix Node commands with
`NODE_OPTIONS="--use-system-ca"`. See `AGENTS.md`.

Spotify credentials go in `.env` (never committed):

```
SPOTIFY_CLIENT_ID="..."
SPOTIFY_CLIENT_SECRET="..."
```

Verify with `corepack pnpm test:spotify`. Note that our current dev app is
**restricted**: `/v1/artists/{id}` returns no `followers`, `popularity`, or
`genres`, and `top-tracks` returns 403. Diagnosing this is verification task V1 in
`PLAN.md` §7.

## Commands

```bash
corepack pnpm dev                       # dev server
corepack pnpm build                     # production build
corepack pnpm test                      # unit tests
corepack pnpm db:up                     # start Postgres + Redis
corepack pnpm db:migrate                # apply committed migrations
corepack pnpm db:validate               # validate Prisma schema
corepack pnpm seed                      # add idempotent demo artists
corepack pnpm backup                    # pg_dump local Postgres to backups/
corepack pnpm import:csv -- leads.csv   # import artists and Spotify IDs

corepack pnpm discover:spotify -- "<playlist-url>"
corepack pnpm sync:spotify-playlists
corepack pnpm research:spotify-playlists
corepack pnpm research:spotify-streams
```

⚠️ The two `research:*` commands write CSVs to `archive/`, not to the database,
and their cache never expires — a second run re-emits stale numbers under a fresh
timestamp. Do not use them for time-series analysis. `PLAN.md` M1.5 replaces them.

CSV import columns:
`artist_name, spotify_url, tiktok_url, instagram_url, youtube_url, genre, location, status, notes, source`

## Layout

M0 workspace layout:

```
apps/web/                 Next.js dashboard
packages/core/            pure scoring and anomaly functions
packages/db/              Prisma schema, migrations, generated client boundary
ops/docker-compose.yml    local Postgres 16 + Redis
jobs/                     operating scripts
scripts/                  research and operations scripts
tests/                    parser, scoring, and anomaly unit tests
archive/                  one-shot research artifacts (not live data)
```

## Scoring

The prototype scoring function remains in `packages/core/src/scoring.ts`; its
absolute thresholds are replaced by cohort-relative scoring in `PLAN.md` M5.

## Legal and operational notes

Collection targets publicly accessible data. This still breaches platform ToS, so
account and IP termination is treated as an engineering reliability problem
(circuit breakers, account pools, raw payload archive).

Two hard rules, both in `PLAN.md` §9:
- Bot accounts ship in `PUBLIC_ONLY` mode. Using bot follows to reach content
  behind a privacy setting requires written founder sign-off and counsel review.
- No autonomous outreach. The system drafts messages; a human sends them.

Never commit credentials. `.env` is gitignored.
