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

Set this before Prisma, pnpm, or scripts that make HTTPS calls. Without it you
get `SELF_SIGNED_CERT_IN_CHAIN`.

## Verification — run before claiming work is done

```bash
export NODE_OPTIONS="--use-system-ca"
corepack pnpm db:validate       # Postgres schema is parseable and consistent
corepack pnpm exec tsc --noEmit # typecheck (the fastest useful signal)
corepack pnpm test              # node:test unit tests
corepack pnpm build             # full Next.js production build
```

All four must pass. Run schema validation after any schema edit.

## Known traps

**1. A merge conflict was once committed into the Prisma schema** (fixed
2026-08-12). It left `<<<<<<<`/`=======`/`>>>>>>>` markers in the `Artist` model,
which broke validation and client generation on every clean clone for several
commits. The authoritative schema is `packages/db/prisma/schema.prisma`. Before
committing, check:

```bash
git diff --cached | grep -E '^\+(<<<<<<< |>>>>>>> |={7}$)'
```

`PLAN.md` M0.2 adds a CI gate for this. Until then, check by hand.

**2. `prisma generate` fails with `EPERM ... rename query_engine-windows.dll.node`**
when a `next dev` or stray `node` process is holding the DLL. Kill it first:

```bash
taskkill //F //IM node.exe   # closes dev servers too
corepack pnpm prisma:generate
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
corepack pnpm install
NODE_OPTIONS="--use-system-ca" corepack pnpm db:up
NODE_OPTIONS="--use-system-ca" corepack pnpm db:migrate
NODE_OPTIONS="--use-system-ca" corepack pnpm prisma:generate
NODE_OPTIONS="--use-system-ca" corepack pnpm seed
NODE_OPTIONS="--use-system-ca" corepack pnpm dev     # http://localhost:3000
NODE_OPTIONS="--use-system-ca" corepack pnpm daily

# Spotify connectivity check — pass secrets via env, never in a committed file
SPOTIFY_CLIENT_ID="..." SPOTIFY_CLIENT_SECRET="..." \
  NODE_OPTIONS="--use-system-ca" corepack pnpm test:spotify
```

## Spotify API status

- `apps/web/lib/spotify.ts` uses the `client_credentials` flow.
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

- Local development uses Postgres 16 and Redis from `ops/docker-compose.yml`.
  Start Docker Desktop, then run `corepack pnpm db:up` and `corepack pnpm db:migrate`.
- The authoritative Prisma schema and committed migration history live in
  `packages/db/prisma/`; `@aura/db` is the sole Prisma client owner.
- Prisma enum types represent finite database vocabularies. Keep browser-facing
  display options outside `packages/core` and do not reintroduce validation arrays there.
- Legacy `prisma/dev.db` artifacts remain ignored only to protect existing local
  files; they are not part of the runtime or migration path.

## Conventions

- `packages/core` (post-M0) must stay pure: no `@prisma/client`, `@aura/db`,
  `fetch`, or `fs`. Plain objects in, plain objects out.
- Append-only means append-only. Never `UPDATE` or `DELETE` an `Observation`.
- `observedAt` is always the time of the network response, never write time.
- A missing metric is `null`, never `0`.

## Secrets

`.env` is gitignored. Never commit Spotify keys, bot-account credentials, proxy
config, or production DB URLs. The fixed local Docker settings in `.env.example`
are development-only. Pass secrets via environment variables for one-off scripts.
Bot credentials belong in the secret store with only a `credentialRef` in Postgres.
