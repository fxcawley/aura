# Agent Notes: AuRa A&R Research Tool

This file captures project-specific commands and environment quirks discovered
while working on the repo.

## Environment

- Platform: Windows with a MINGW64 shell.
- Corporate network uses a self-signed certificate, so Node/Prisma commands need
  the system CA store:

```bash
export NODE_OPTIONS="--use-system-ca"
```

Set this before any `npx prisma ...`, `npm run build`, `npm run dev`, or `npm run daily` command.

## Common Commands

```bash
# Install deps and set up the local SQLite DB
npm install
NODE_OPTIONS="--use-system-ca" npx prisma generate
NODE_OPTIONS="--use-system-ca" npx prisma db push
NODE_OPTIONS="--use-system-ca" npm run seed

# Run the dev server
NODE_OPTIONS="--use-system-ca" npm run dev

# Production build
NODE_OPTIONS="--use-system-ca" npm run build

# Daily scoring / refresh job
NODE_OPTIONS="--use-system-ca" npm run daily

# Test Spotify API connectivity (do not put credentials in committed files)
SPOTIFY_CLIENT_ID="..." SPOTIFY_CLIENT_SECRET="..." NODE_OPTIONS="--use-system-ca" npm run test:spotify
```

## Spotify Notes

- The official Spotify Web API uses the `client_credentials` flow in `lib/spotify.ts`.
- The provided "test" app authenticates successfully but currently only returns
  basic artist metadata (id, name, images). Followers, popularity, genres,
  and top tracks are restricted / 403.
- The client now degrades gracefully: it does not crash and it does not
  overwrite manual follower counts with zeros.

## Secrets

- `.env` is gitignored. Never commit Spotify keys, DB credentials, or other secrets.
- Pass secrets via environment variables for one-off scripts.

## Database

- Local SQLite file at `prisma/dev.db` (gitignored).
- Prisma schema is `prisma/schema.prisma`.
- `MetricSnapshot` is keyed to `startOfUtcDay()` so re-running the daily job
  upserts instead of duplicating.

## Product branding and UI

- Always spell the product name **AuRa**: uppercase A and R, lowercase u and final a. Apply this to logos, titles, labels, copy, and documentation; never use CSS text transforms that change this casing. Existing technical identifiers and paths need not be renamed.
- The priority chart keeps artist dashboards inline and sorts by descending score. Do not add artist row numbers, monthly listeners, signing-status controls, tags, or time-in-chart columns. Signing verification belongs in the backend.
- Chart columns: artist, AuRa score, AuRa score history, 7-day TikTok follower/like velocity, 7-day Spotify top-10 catalog velocity, 7-day Instagram follower velocity, Reach out.
