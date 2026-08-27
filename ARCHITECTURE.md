# Aura architecture

Aura is currently a Spotify-first data product. This document describes the system we are building now, not possible future infrastructure.

## Product flow

```text
Spotify playlist
  -> artists, exact identities, tracks, credits
  -> daily cumulative playcount observations
  -> daily deltas and velocity
  -> artist momentum percentile
  -> ranked artists in the dashboard
```

A feature is not part of the product path until it writes durable data that affects a recommendation.

## Components

### Web app

`apps/web` contains the Next.js dashboard. It reads artists, identities, suppressions, evidence, contacts, daily metrics, and scores from Postgres.

The web app does not own collection logic.

### Collector

`services/collector` contains Spotify network clients and daily processing jobs.

- `spotify/playlist.ts` fetches playlist metadata and tracks, preferring the official paginated API.
- `spotify/trackPage.ts` fetches a public track page and stores a fresh playcount observation.
- `runtime/trackRun.ts` selects stored tracks and records collection runs.
- `runtime/rollupJob.ts` writes daily metrics from observations.
- `runtime/scoreJob.ts` writes the first Spotify momentum score.

Collection is sequential. Rate limiting is handled with lower request volume before infrastructure is added.

### Core

`packages/core` contains pure functions. It does not access Postgres, the filesystem, or the network.

The current product path uses:

- Spotify page parsers
- UTC date helpers
- counter rollup logic

Pure functions make the calculations reproducible and easy to test against captured inputs.

### Database

`packages/db` owns the Prisma schema, migrations, and persistence helpers.

Postgres is the source of truth. Redis is available locally but is not required by the current sequential collector.

## Data model

### Artist identity

`ArtistIdentity` has a unique `(platform, externalId)` constraint. Display names are for people and search; they are never identity keys.

### Tracks and credits

`Track` stores a platform track ID. `TrackArtist` joins each track to every credited artist and marks primary credits.

This link is required for scoring: an observation belongs to a track, and a track belongs to one or more artists.

### Observations

`Observation` stores one metric value received during one collector run. Track observations include both the external subject ID and an internal `trackId` foreign key.

Observations are append-only. Postgres rejects updates and deletes. Corrections happen in derived data, not by rewriting collection history.

`observedAt` is captured immediately after the network response arrives. It is not generated later by a database writer or cache reader.

### Daily metrics

`MetricDaily` is derived and can be rebuilt. For cumulative Spotify playcounts:

- the last observation in a UTC day is the daily value
- a missing previous day produces a `null` delta
- a lower counter produces a `null` delta and a regression signal
- velocity uses the actual elapsed time between observations

Each row stores `lastObservedAt` so the calculation can be reproduced.

### Scores

`CandidateScore` is versioned by artist, day, and score version.

The initial score is `spotify-momentum-v0`:

1. sum daily velocity across an artist's primary tracks
2. compare that value with all eligible artists that have enough data that day
3. store the percentile, inputs, and a short explanation

This is intentionally provisional. It gives the team real ranked output while history accumulates. More complex anomaly detection is only useful after enough daily observations exist.

### Suppression

`Suppression` stores reasons an artist should not surface. Rows may expire. Artists and their observations remain in the database so later decisions can be understood.

## Daily run

`pnpm daily` performs four steps in order:

1. select persisted Spotify tracks linked to candidate or monitored artists
2. collect one fresh track-page observation per track
3. rebuild affected daily metrics idempotently
4. write Spotify momentum scores for artists with non-null velocity

A second snapshot on a later UTC day is required before daily velocity can exist.

## Boundaries

- Only `packages/db` owns Prisma.
- `packages/core` stays pure.
- Collectors write observations; they do not write invented daily values.
- Rollups and scores may be rebuilt; observations may not.
- Platform IDs are preserved at ingestion.
- Secrets remain outside the repository.

## Deferred systems

Instagram, TikTok, tastemaker graphs, browser account pools, proxy rotation, distributed queues, raw payload storage, outreach automation, and customer packaging are outside the current architecture.

They will be reconsidered after the Spotify path has run reliably and label partners have judged its ranked output useful.
