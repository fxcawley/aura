# Agent Notes — Aura

Project-specific commands and environment quirks. **`PLAN.md` is the authoritative
build plan and the only TODO list** — read it before starting work. Do not create
new roadmaps, task lists, or planning docs.

## Git commits

Do not add Devin-generated signature or attribution trailers to commits, including
`Generated with [Devin](https://devin.ai)` and `Co-Authored-By: Devin`. Do not
GPG-sign commits on Devin's behalf.

## Environment

Windows + MINGW64 shell. The corporate network uses a self-signed root CA, so Node
must be told to use the system trust store:

```bash
export NODE_OPTIONS="--use-system-ca"
```

Set this before any `npx prisma ...`, `npm run build`, `npm run dev`,
`npm run daily`, or any script that makes HTTPS calls. Without it you get
`SELF_SIGNED_CERT_IN_CHAIN`.

## Verification — run before claiming work is done

```bash
export NODE_OPTIONS="--use-system-ca"
npx prisma validate     # schema is parseable and consistent
npx tsc --noEmit        # typecheck (this is the fastest useful signal)
npm test                # node:test unit tests — 13 passing as of 2026-08-12
npm run build           # full Next.js production build
```

All four must pass. `npx prisma validate` is cheap and catches the class of bug
described below; run it after any schema edit.

## Known traps

**1. A merge conflict was once committed into `prisma/schema.prisma`** (fixed
2026-08-12). It left `<<<<<<<`/`=======`/`>>>>>>>` markers in the `Artist` model,
which broke `prisma validate` and `prisma generate` on every clean clone for
several commits. Before committing, check:

```bash
git diff --cached | grep -E '^\+(<<<<<<< |>>>>>>> |={7}$)'
```

`PLAN.md` M0.2 adds a CI gate for this. Until then, check by hand.

**2. `prisma generate` fails with `EPERM ... rename query_engine-windows.dll.node`**
when a `next dev` or stray `node` process is holding the DLL. Kill it first:

```bash
taskkill //F //IM node.exe   # closes dev servers too
npx prisma generate
```

This is a Windows file-lock issue, not a schema problem.

**3. The `research:*` scripts are not a data pipeline.** They write CSVs to
`archive/research-2026-08/` and touch no database table. Their JSON cache **never
expires**, and `observed_at` is stamped with `new Date()` at write time rather than
the actual fetch time — so a second run re-emits yesterday's numbers under today's
timestamp. Never use their output for day-over-day math. `PLAN.md` M1.5 replaces
them with correctly-timestamped `Observation` rows.

**4. Spotify's `playcount` is a lifetime cumulative counter**, not a daily figure.
Any "streams today" number must be derived by differencing daily snapshots that we
collect ourselves. See `PLAN.md` D7.

**5. Two signed/unsigned classifiers currently exist** and disagree:
`lib/unsignedClassifier.ts` (13-term toy, wired into the UI) and the real
rules-based one inside `scripts/researchSpotifyPlaylists.ts` (CSV-only). `PLAN.md`
M1.7/M1.8 consolidates them. Do not add a third.

## Common commands

```bash
npm install
NODE_OPTIONS="--use-system-ca" npx prisma generate
NODE_OPTIONS="--use-system-ca" npx prisma db push
NODE_OPTIONS="--use-system-ca" npm run seed
NODE_OPTIONS="--use-system-ca" npm run dev     # http://localhost:3000
NODE_OPTIONS="--use-system-ca" npm run daily

# Spotify connectivity check — pass secrets via env, never in a committed file
SPOTIFY_CLIENT_ID="..." SPOTIFY_CLIENT_SECRET="..." \
  NODE_OPTIONS="--use-system-ca" npm run test:spotify
```

## Spotify API status

- `lib/spotify.ts` uses the `client_credentials` flow.
- Our current dev app is **restricted**: auth succeeds, but `/v1/artists/{id}`
  returns only `id`, `name`, `images`, `external_urls` — no `followers`,
  `popularity`, or `genres` — and `/top-tracks` returns 403.
- The client degrades gracefully: it does not crash and does not overwrite manual
  follower counts with zeros. Keep that property.
- Diagnosing the restriction is verification task **V1** in `PLAN.md` §7. Do not
  build around it until V1 is answered; the fix may be a dashboard setting.
- Real data currently comes from scraping `open.spotify.com` (embed pages for
  playlists, full pages for copyright + playcount), not the official API.

## Database

- Local SQLite at `prisma/dev.db` (gitignored). Being replaced by Postgres in
  `PLAN.md` M0.4 — do not invest in SQLite-specific workarounds.
- Enum-like columns are `String` with validation arrays in `lib/constants.ts` only
  because SQLite lacks enums. These become real Prisma enums under Postgres.
- Snapshots are keyed to `startOfUtcDay()` so re-running the daily job upserts
  rather than duplicating.

## Conventions

- `packages/core` (post-M0) must stay pure: no `@prisma/client`, no `fetch`, no
  `fs`. Plain objects in, plain objects out.
- Append-only means append-only. Never `UPDATE` or `DELETE` an `Observation`.
- `observedAt` is always the time of the network response, never write time.
- A missing metric is `null`, never `0`.

## Secrets

`.env` is gitignored. Never commit Spotify keys, bot-account credentials, proxy
config, or DB URLs. Pass secrets via environment variables for one-off scripts.
Bot credentials belong in the secret store with only a `credentialRef` in Postgres.
