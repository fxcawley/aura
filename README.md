# Aura

Aura ranks unsigned artists by recent audience momentum so an A&R team can spend its time on a short list rather than a feed.

The first product version uses Spotify track playcounts. Aura stores a fresh cumulative playcount each day, derives stream velocity, aggregates it to the primary artist, and ranks artists against the monitored population.

## Project documents

- `PLAN.md` is the only build plan and TODO list.
- `ARCHITECTURE.md` describes the current system and near-term data flow.
- `AGENTS.md` contains environment and verification notes.
- `CHANGELOG.md` records shipped changes.

## Current state

Implemented:

- Postgres 16 and Redis for local development
- exact artist identities keyed by `(platform, externalId)`
- stored tracks and primary/featured artist credits
- Spotify playlist pagination with an embed fallback
- Spotify track-page parsing and append-only playcount observations
- daily counter rollup logic with gap and regression handling
- a Spotify-only momentum score writer
- artist, suppression, evidence, contact, and score views in the web app

Still to prove in a running environment:

- populate the track universe from real playlists
- collect on consecutive days so velocity is non-null
- verify the daily rollup and score writers against real observations
- run unattended for 14 days and review the ranked output with label partners

TikTok, Instagram, tastemaker graphs, proxy infrastructure, automated outreach, and customer packaging are deliberately deferred. See `PLAN.md`.

## Setup

Requirements: Node 20 or newer, Corepack, and Docker Desktop.

```bash
cp .env.example .env
export NODE_OPTIONS="--use-system-ca"
corepack pnpm install
corepack pnpm db:up
corepack pnpm db:migrate
corepack pnpm prisma:generate
corepack pnpm seed
corepack pnpm dev
```

The web app runs at `http://localhost:3000`.

The `NODE_OPTIONS` export is required on the corporate network because Node must use the system certificate store.

## Start collecting

Set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` in the uncommitted `.env` file. The credentials are used for playlist pagination. Track-page playcounts come from public Spotify pages.

Persist a playlist and its artist/track relationships:

```bash
corepack pnpm discover:spotify -- "<playlist URL>"
```

Collect every eligible stored Spotify track:

```bash
corepack pnpm collect:spotify-tracks
```

Run collection, daily rollups, and scoring together:

```bash
corepack pnpm daily
```

Collection is sequential by default. Keep it that way until observed rate limits justify a more complicated worker system.

## Common commands

```bash
corepack pnpm dev
corepack pnpm build
corepack pnpm test
corepack pnpm db:up
corepack pnpm db:migrate
corepack pnpm db:validate
corepack pnpm prisma:generate
corepack pnpm seed
corepack pnpm backup
corepack pnpm import:csv -- leads.csv
corepack pnpm test:spotify
```

The `research:*` scripts write archival CSVs and use a permanent cache. They do not populate the product database and must not be used for time-series calculations.

## Repository layout

```text
apps/web/                 Next.js dashboard
services/collector/       Spotify collection and daily processing
packages/core/            pure parsers, rollups, and scoring utilities
packages/db/              Prisma schema, migrations, and persistence helpers
jobs/                     scheduled entry points
scripts/                  operator commands and archived research utilities
ops/                      local Postgres and Redis
```

## Data rules

- Never join artists by display name.
- Never update or delete an observation.
- Use the network response time for `observedAt`.
- Treat missing data as `null`, not zero.
- Derive daily Spotify streams by differencing cumulative playcounts.
- Do not commit credentials or production connection strings.
