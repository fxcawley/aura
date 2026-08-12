# Aura — Authoritative Build Plan (Beta / Encrypted Demo)

**Status:** Authoritative. This document supersedes `RESEARCH_BRIEF.md` and
`AURA DOCS INIT.txt` (both deleted; recoverable via `git show 62c714f:<file>`).
If any other doc in this repo contradicts this file, **this file wins** and the
other doc is a bug.

**Audience:** the engineer or coding agent implementing each task. Every task
states what to build, where the code goes, and how it is verified. Do not invent
scope that is not here. If a task seems to require a decision, the decision is
already recorded in §2 — go read it.

**Owner:** CTO. **Contributors:** L. Cawley (eng/ML), J. Douggall (A&R domain +
Spotify research).

---

## 1. What we are building, in one paragraph

Aura is an anomaly-detection system over a persistent universe of music artists.
It ingests cross-platform engagement signals (Spotify stream velocity, TikTok
audio usage, Instagram engagement depth, and — our differentiator — the graph of
*who follows the artist*, weighted by whether those followers are A&Rs,
influencers, or archive pages), scores each artist, and surfaces only the small
number that cross a dynamic, cohort-relative threshold. The output is a weekly
research report of the kind a major-label research A&R team produces by hand,
delivered to a creative A&R's inbox with contact information attached and an
outreach workflow they can advance in one click.

**The product is the filter, not the feed.** Value comes from what we suppress.
A run that surfaces 12 artists from a universe of 50,000 is a success. A run that
surfaces 400 is a failure, even if all 400 are good.

---

## 2. Decisions already made (do not relitigate)

| # | Decision | Rationale |
|---|---|---|
| D1 | **Postgres 16 everywhere.** SQLite is dropped. | We need `BIGINT`, real window functions for velocity/percentile math, `JSONB` for score explanations, and concurrent writers (collector workers + web). SQLite blocks all four. |
| D2 | **pnpm monorepo**, 5 packages (§4). | Collectors must ship to *our* cloud while the web app ships to *the customer*. One repo, separate deploy artifacts. |
| D3 | **Thin-client beta.** The encrypted container we hand out contains the web app + a local Postgres seeded from a signed snapshot bundle we generate. Collectors never run on customer hardware. | Protects bot accounts, proxies, and our scraping IP. A shipped collector = a leaked credential set and a banned account pool within a week. |
| D4 | **Own headless collector (Playwright + residential proxies) first.** Device farm is a *contingency*, triggered by the tripwire in §9.4, not a starting point. | Per L. Cawley: prove blocks empirically before spending weeks on Android infra. |
| D5 | **All raw collected data is append-only.** An `Observation` row is never updated or deleted. `observedAt` is the wall-clock time of the **network response**, never `new Date()` at write time. | This is the direct fix for the fabricated-timestamp bug in `scripts/researchSpotifyTrackStreams.ts:173`. Every velocity number we ever produce depends on it. |
| D6 | **Artist identity is `(platform, externalId)`, never a display name.** | The current pipeline keys on `normalized(artistName)`, which merges homonyms and produced a Morse-code glyph as a primary key. `spotifyTrackPage.ts:56` already returns a real Spotify `artistId` and throws it away. |
| D7 | **Cumulative counters are differenced by us.** Spotify exposes lifetime `playcount`; there is no daily number. Velocity is a derived quantity we own. | Corrects the central misunderstanding in the meeting notes. |
| D8 | **Scoring is cohort-relative and gated multiplicatively.** Absolute thresholds (`views >= 50000`) are deleted. | A 50k-view threshold is meaningless across a universe containing both Bad Bunny and a 900-follower bedroom producer. Today's `lib/scoring.ts` is full of these. |
| D9 | **No audio model in the beta.** No SAE, no embeddings, no CLAP, no disentanglement. | Per the meeting: "the music is not really that important anymore." Our alpha is engagement, not audio similarity. The AI-music filter (§8.5) is metadata heuristics only. This is a deliberate descope of ~6 weeks of R&D. |
| D10 | **Instagram bot pool ships in `PUBLIC_ONLY` mode for the beta.** The follow-to-access capability is built but disabled behind a flag requiring named sign-off. | See §9.3. This is the one place I am overriding the stated preference; read the reasoning before flipping the flag. |
| D11 | **Signing classification is evidence-accumulating, not a single verdict.** Many `SigningEvidence` rows per artist; verdict is derived and recomputed. | 62% `REVIEW` today because one track's copyright is generalized to an artist's whole catalog. |
| D12 | **The exclusion term list is vendored into the repo** as versioned YAML. The Google Doc becomes an *import source*, run deliberately. | A doc edit currently mutates every classification silently, with no diff and no rollback. |

---

## 3. Product theses to validate (from the 2026-08 meeting)

These are hypotheses, not requirements. Each gets a measurable check. Keep them
visible; they are why the system is shaped the way it is.

| # | Thesis | How the system tests it |
|---|---|---|
| T1 | The funnel runs TikTok → Spotify → Instagram. TikTok is earliest but shallowest; Instagram indicates superfans (shows, merch). | §8.4 `translation` component computes lagged correlation between TikTok sound velocity and Spotify stream velocity per artist. If the lag is not positive and TikTok-leading across the cohort, T1 is false and weights change. |
| T2 | TikTok virality that does not convert to streams is worthless. | Same component. Artists with high sound velocity and flat streams get *penalized*, not rewarded. Report the count of such artists weekly — it sizes the noise floor. |
| T3 | Discovery has a time component: if 50 A&Rs already follow, we are late. | §8.3 `tastemaker` component scores **new** A&R follow edges in the trailing window and applies an explicit lateness penalty on the *cumulative* A&R count. |
| T4 | ~50% of new DSP uploads are AI text-to-music and must be filtered. | §8.5 AI-likelihood gate. Measure: hand-label 200 sampled candidates, report precision/recall of the gate. |
| T5 | Audio quality (evidence of real studio spend) proxies artist seriousness. | **Not in beta** (D9). Logged here so it is not lost. |
| T6 | Manager/A&R social graph density predicts artist success. | §8.3 stores the graph. Analysis deferred to post-beta; the data will exist. |

---

## 4. Repository layout (target)

Restructure in M0. Paths below are authoritative — use them exactly.

```
aura/
├─ apps/
│  └─ web/                     Next.js 15 dashboard. SHIPS TO CUSTOMER.
│     ├─ app/                  (moved from ./app)
│     └─ components/           (moved from ./components)
├─ services/
│  ├─ hub/                     Fastify. OUR CLOUD ONLY. Ingest + snapshot API.
│  └─ collector/               BullMQ workers + Playwright. OUR CLOUD ONLY.
│     ├─ src/spotify/
│     ├─ src/tiktok/
│     ├─ src/instagram/
│     ├─ src/browser/          Playwright pool, proxy, fingerprint, account lease
│     └─ src/runtime/          queue, budget, circuit breaker, run ledger
├─ packages/
│  ├─ db/                      Prisma schema + generated client + migrations
│  ├─ core/                    PURE FUNCTIONS ONLY. scoring, anomaly, resolve,
│  │                           signing, ai-filter, contacts, cohorts
│  └─ contracts/               Zod schemas shared across process boundaries
├─ data/
│  ├─ signing-rules.yaml       Vendored exclusion terms (D12)
│  ├─ tastemakers.yaml         Seed A&R / influencer registry
│  └─ playlists.yaml           Vendored playlist registry
├─ ops/
│  ├─ docker-compose.yml       Local dev: postgres + redis
│  ├─ Dockerfile.web
│  ├─ Dockerfile.collector
│  └─ package-beta.sh          Encrypted beta artifact builder
├─ archive/research-2026-08/    Jared's CSVs, moved out of ./reports
└─ PLAN.md ARCHITECTURE.md README.md AGENTS.md CHANGELOG.md
```

**`packages/core` must have zero imports from `@prisma/client`, `node:fs`, or
`fetch`.** It takes plain objects and returns plain objects. This is what makes
scoring testable and backtestable offline. Enforce with a lint rule in M0.

---

## 5. Data model

Full Prisma schema goes in `packages/db/prisma/schema.prisma`. Below is the
authoritative design; write it exactly, then `prisma migrate dev`.

### 5.1 Identity and universe

```prisma
model Artist {
  id             String   @id @default(cuid())
  displayName    String
  normalizedName String            // for search only, NEVER a join key (D6)
  countryCode    String?
  primaryGenre   String?
  universeState  String   @default("CANDIDATE") // CANDIDATE|MONITORED|SUPPRESSED
  cohortId       String?           // FK Cohort, recomputed weekly
  discoveredAt   DateTime @default(now())
  identities     ArtistIdentity[]
  accounts       SocialAccount[]
  evidence       SigningEvidence[]
  contacts       ContactCandidate[]
  scores         CandidateScore[]
  suppressions   Suppression[]
  @@index([universeState, cohortId])
}

model ArtistIdentity {
  id         String @id @default(cuid())
  artistId   String
  platform   String            // SPOTIFY|TIKTOK|INSTAGRAM|YOUTUBE|MUSICBRAINZ
  externalId String            // Spotify artist ID, IG user pk, TikTok sec_uid
  confidence Float  @default(1.0)
  method     String            // EXACT_ID|LINK_IN_BIO|NAME_MATCH|MANUAL
  artist     Artist @relation(fields: [artistId], references: [id], onDelete: Cascade)
  @@unique([platform, externalId])   // THE join key
  @@index([artistId])
}
```

`@@unique([platform, externalId])` is the single most important constraint in the
schema. Everything else is downstream of getting identity right.

**Suppression = the persistence constraint from the brief.** The universe is
filtered, never deleted.

```prisma
model Suppression {
  id        String    @id @default(cuid())
  artistId  String
  reason    String    // ALREADY_SIGNED|OUTREACH_SENT|IN_CONVERSATION|PASSED|
                      // SNOOZED|NOT_AN_ARTIST|AI_GENERATED|DUPLICATE
  note      String?
  createdBy String
  expiresAt DateTime? // null = permanent. SNOOZED sets this.
  createdAt DateTime  @default(now())
  artist    Artist    @relation(fields: [artistId], references: [id], onDelete: Cascade)
  @@index([artistId, expiresAt])
}
```

An artist is eligible for surfacing iff no `Suppression` row exists with
`expiresAt IS NULL OR expiresAt > now()`. Implement as one SQL view,
`v_eligible_artist`, and use it everywhere. Do not reimplement the predicate.

### 5.2 Observations (append-only) and rollups (derived)

```prisma
model Observation {
  id         BigInt   @id @default(autoincrement())
  subjectType String  // ARTIST|TRACK|SOCIAL_ACCOUNT|SOUND|POST
  subjectId   String
  platform    String
  metric      String  // see metric vocabulary below
  valueNum    BigInt?
  valueFloat  Float?
  valueKind   String  // COUNTER (monotonic lifetime) | GAUGE (point-in-time)
  observedAt  DateTime           // D5: time of NETWORK RESPONSE
  runId       String
  rawKey      String?            // object-store key of the raw payload
  run         CollectorRun @relation(fields: [runId], references: [id])
  @@index([subjectType, subjectId, metric, observedAt])
  @@index([runId])
}
```

**Metric vocabulary** (freeze this in `packages/contracts/src/metrics.ts` as a
const union; adding a metric is a one-line change plus a migration-free deploy):

| metric | subject | kind | source |
|---|---|---|---|
| `spotify.track.playcount` | TRACK | COUNTER | track page `initialState` |
| `spotify.artist.monthlyListeners` | ARTIST | GAUGE | artist page (verify V4) |
| `spotify.artist.followers` | ARTIST | GAUGE | official API |
| `spotify.artist.popularity` | ARTIST | GAUGE | official API |
| `tiktok.account.followers` | SOCIAL_ACCOUNT | GAUGE | profile |
| `tiktok.account.hearts` | SOCIAL_ACCOUNT | COUNTER | profile |
| `tiktok.sound.videoCount` | SOUND | COUNTER | music page |
| `tiktok.post.playCount` | POST | COUNTER | post |
| `instagram.account.followers` | SOCIAL_ACCOUNT | GAUGE | profile |
| `instagram.post.likeCount` | POST | GAUGE | post |
| `instagram.post.commentCount` | POST | GAUGE | post |
| `instagram.audio.postCount` | SOUND | COUNTER | reels audio page |

`COUNTER` vs `GAUGE` is not cosmetic. The rollup differences counters and
averages gauges. Mislabelling one silently corrupts velocity.

```prisma
model MetricDaily {
  id          BigInt   @id @default(autoincrement())
  subjectType String
  subjectId   String
  metric      String
  day         DateTime            // 00:00 UTC
  value       BigInt?             // last observation in the day
  delta1d     BigInt?             // COUNTER only; null if prior day missing
  delta7d     BigInt?
  velocity    Float?              // delta1d normalised per 24h of actual elapsed
  accel       Float?              // velocity(d) - mean(velocity(d-7..d-1))
  obsCount    Int      @default(0)
  isImputed   Boolean  @default(false)
  @@unique([subjectType, subjectId, metric, day])
  @@index([metric, day])
}
```

Rules for the rollup job (`packages/core/src/rollup.ts`):
- `delta1d` is `null`, **not zero**, when the previous day has no observation.
  Zero is a claim about the world; null is an absence. Scoring must treat them
  differently or every gap becomes a fake plateau.
- `velocity = delta / (hoursElapsed / 24)` using real observation timestamps, not
  nominal day boundaries. Scrapes drift.
- If a `COUNTER` decreases, do **not** emit a negative delta. Emit `null`, set
  `isImputed`, and log a `COUNTER_REGRESSION` anomaly. Spotify occasionally
  revises playcounts and a negative delta will poison the z-scores.

### 5.3 The social graph — our differentiator

```prisma
model SocialAccount {
  id          String   @id @default(cuid())
  platform    String
  externalId  String
  handle      String
  displayName String?
  artistId    String?           // null if not an artist (A&R, influencer, fan)
  kind        String   @default("UNKNOWN") // ARTIST|AR|INFLUENCER|ARCHIVE|LABEL|
                                          // MANAGER|PRESS|FAN|UNKNOWN
  isPrivate   Boolean  @default(false)
  isVerified  Boolean  @default(false)
  followerCt  BigInt?
  lastSeenAt  DateTime?
  artist      Artist?  @relation(fields: [artistId], references: [id])
  @@unique([platform, externalId])
  @@index([kind])
}

model Tastemaker {
  id          String   @id @default(cuid())
  accountId   String   @unique
  tier        String   // T1_MAJOR_AR|T2_INDIE_AR|T3_MANAGER|T4_INFLUENCER|
                       // T5_ARCHIVE_PAGE|T6_PLAYLIST_CURATOR
  weight      Float    // 0..1, hand-set per tier, tuned later
  employer    String?  // "Capitol", "Interscope", "independent"
  sourceNote  String
  verifiedBy  String
  account     SocialAccount @relation(fields: [accountId], references: [id])
}

model FollowEdge {
  id           BigInt   @id @default(autoincrement())
  followerId   String   // SocialAccount.id — the A&R / influencer
  followeeId   String   // SocialAccount.id — the artist
  firstSeenAt  DateTime            // when WE first observed the edge
  lastSeenAt   DateTime
  lostAt       DateTime?           // set when a sweep no longer sees it
  discoveredBy String              // collector run id
  @@unique([followerId, followeeId])
  @@index([followeeId, firstSeenAt])
  @@index([followerId, lastSeenAt])
}
```

**How the A&R-accrual signal is actually computed.** This is the crown jewel;
implement it exactly.

Direction matters. Do **not** enumerate an artist's followers (expensive, often
throttled, and for a 200k-follower artist, hopeless). Instead **enumerate the
*following* list of every account in `Tastemaker`** — an A&R follows maybe 2,000
accounts, which is one cheap paginated sweep. Then:

1. Nightly, for each `Tastemaker` account due for a sweep, fetch its full
   *following* list.
2. Upsert `FollowEdge(followerId=tastemaker, followeeId=each)`. New rows get
   `firstSeenAt = now()`. Existing rows get `lastSeenAt = now()`.
3. Any edge for that follower whose `lastSeenAt` is older than the current sweep
   gets `lostAt = now()` (an unfollow — itself a negative signal).
4. **Any `followeeId` we have never seen before is a discovery event.** An A&R we
   trust just started following an unknown account. That is the single
   highest-value lead source in the system, and it costs one request. Feed it
   into the universe as a `CANDIDATE` artist.

This inverts the expensive problem into a cheap one and gives us discovery for
free. Sweep cost: ~250 tastemakers × ~2k follows = one paginated crawl per
account per night.

```prisma
model Sound {
  id           String @id @default(cuid())
  platform     String            // TIKTOK|INSTAGRAM
  externalId   String
  title        String?
  artistId     String?           // resolved owner
  isOriginal   Boolean @default(false)
  @@unique([platform, externalId])
}

model SoundUsage {                // who is posting with this audio
  id         BigInt   @id @default(autoincrement())
  soundId    String
  creatorId  String              // SocialAccount.id
  postExtId  String
  postedAt   DateTime?
  playCount  BigInt?
  observedAt DateTime
  @@unique([soundId, postExtId])
  @@index([soundId, observedAt])
}
```

`SoundUsage.creatorId` is what makes "don't scrape volume, scrape influencer
volume" real. 10,000 posts from 0-follower accounts is a bot farm. 40 posts from
creators averaging 200k followers is a hit. The scoring component weights each
usage by the creator's follower count and `Tastemaker` tier.

### 5.4 Signing evidence, contacts, scores

```prisma
model SigningEvidence {
  id          BigInt   @id @default(autoincrement())
  artistId    String
  kind        String   // SPOTIFY_COPYRIGHT|SPOTIFY_LABEL|YOUTUBE_PROVIDED_BY|
                       // MUSICBRAINZ_LABEL|PRESS_MENTION|ROSTER_PAGE|MANUAL
  sourceUrl   String
  subjectRef  String?  // the ALBUM this copyright belongs to — never generalize
  rawText     String
  extractedOrg String?
  verdict     String   // MAJOR|INDIE_LABEL|SERVICES_DISTRIBUTOR|SELF_RELEASED|
                       // AMBIGUOUS
  confidence  Float
  ruleVersion String
  observedAt  DateTime
  artist      Artist   @relation(fields: [artistId], references: [id], onDelete: Cascade)
  @@index([artistId, kind])
}

model ContactCandidate {
  id         String   @id @default(cuid())
  artistId   String
  channel    String   // EMAIL|PHONE|IG_DM|MANAGEMENT_EMAIL|BOOKING_EMAIL|FORM
  value      String
  ownerRole  String?  // ARTIST|MANAGER|BOOKING|LABEL|UNKNOWN
  sourceKind String   // IG_BIO|LINK_IN_BIO|WEBSITE|YOUTUBE_ABOUT|BANDCAMP|MANUAL
  sourceUrl  String
  confidence Float
  isValid    Boolean?          // set by syntax + MX check only. NEVER send probes.
  observedAt DateTime
  artist     Artist   @relation(fields: [artistId], references: [id], onDelete: Cascade)
  @@unique([artistId, channel, value])
}

model CandidateScore {
  id             BigInt   @id @default(autoincrement())
  artistId       String
  scoreDate      DateTime
  scoreVersion   String
  total          Float
  components     Json     // { momentum: {raw, z, weighted}, ... }
  gates          Json     // { notSigned: 1.0, notAI: 0.0, reason: "..." }
  cohortId       String
  cohortPct      Float             // percentile within cohort
  crossedAt      DateTime?         // first time it passed the threshold
  explanation    Json     // ordered human-readable reason list
  artist         Artist   @relation(fields: [artistId], references: [id], onDelete: Cascade)
  @@unique([artistId, scoreDate])
  @@index([scoreDate, total])
}
```

### 5.5 Collector operations

```prisma
model CollectorRun {
  id          String   @id @default(cuid())
  collector   String   // spotify.trackPage | instagram.following | ...
  status      String   // RUNNING|OK|PARTIAL|FAILED|BLOCKED
  accountId   String?
  proxyId     String?
  startedAt   DateTime @default(now())
  finishedAt  DateTime?
  itemsOk     Int      @default(0)
  itemsFail   Int      @default(0)
  blockSignal String?  // CAPTCHA|LOGIN_WALL|429|403|EMPTY_PAYLOAD|SHAPE_CHANGED
  error       String?
  observations Observation[]
  @@index([collector, startedAt])
}

model CollectorAccount {           // bot accounts. NEVER ships to customers.
  id           String   @id @default(cuid())
  platform     String
  handle       String
  credentialRef String            // pointer into the secret store, not the secret
  status       String   @default("WARMING") // WARMING|HEALTHY|COOLDOWN|
                                            // CHALLENGED|BANNED
  proxyId      String?
  capability   String   @default("PUBLIC_ONLY") // PUBLIC_ONLY|FOLLOW_TO_ACCESS
  dailyBudget  Int      @default(300)
  usedToday    Int      @default(0)
  lastUsedAt   DateTime?
  cooldownTill DateTime?
  createdAt    DateTime @default(now())
  @@unique([platform, handle])
}
```

Credentials live in the secret store (SOPS+age for beta, per §9.5).
`credentialRef` is a key name. **A raw password must never reach Postgres.**

---

## 6. Milestones

Twelve weeks. Each milestone has a hard exit gate; do not start the next until
the gate passes. Weeks are calendar guides, gates are binding.

### M0 — Unblock and restructure (Week 0, ~3 days)

The repo is currently broken. Fix that before anything else.

**M0.1 Fix the committed merge conflict.** `prisma/schema.prisma` lines 29–41
contain `<<<<<<< HEAD` / `=======` / `>>>>>>>` markers. `npx prisma validate`
fails with 7 errors. Resolve to the union of both branches:
`source`, `lastMetricAt`, `lastSpotifyRefreshAt`, `spotifyPopularity`,
`createdAt`, `updatedAt` — each declared exactly once.
*Verify:* `npx prisma validate` exits 0.

**M0.2 Add CI that would have caught it.** `.github/workflows/ci.yml`, on every
push: `pnpm install --frozen-lockfile`, `prisma validate`, `tsc --noEmit`,
`pnpm test`, `pnpm build`, plus a grep gate that fails on `^<<<<<<< ` or
`^>>>>>>> ` in any tracked file. This is non-negotiable — a broken `main` cost us
an unknown number of days already.

**M0.3 Restructure to the §4 layout** with pnpm workspaces. Replace the current
`pnpm-workspace.yaml` (which contains only unanswered `allowBuilds` prompts —
resolve those to `true` for `@prisma/client`, `@prisma/engines`, `esbuild`,
`prisma`, and `false` for `sharp`). Move `app/`→`apps/web/app/`,
`components/`→`apps/web/components/`, split `lib/` into `packages/core/src/`
(pure: `scoring.ts`, `anomaly.ts`, `date.ts`, `constants.ts`) and
`apps/web/lib/` (`prisma.ts`). Move `reports/*` →
`archive/research-2026-08/`. Delete `tsconfig.tsbuildinfo` from git and add to
`.gitignore` (it is a 120KB build artifact currently tracked).

**M0.4 Postgres + Redis via `ops/docker-compose.yml`.** Switch the Prisma
datasource to `postgresql`. Write the §5 schema fresh — do **not** migrate the
SQLite file. There are 3 seed artists in `prisma/dev.db`; they are disposable.
Convert `String` pseudo-enums to real Prisma enums now that Postgres supports
them, and delete the validation arrays in `constants.ts` that existed only to
work around SQLite.

**M0.5 Lint rule enforcing `packages/core` purity** (D-rule in §4). Use
`eslint-plugin-import` `no-restricted-imports` on `@prisma/client`, `node:fs`,
`node:http`, and global `fetch`.

**Gate M0:** clean clone → `pnpm i && pnpm db:up && pnpm db:migrate && pnpm test
&& pnpm build` succeeds on a machine that has never seen the repo. CI green.

---

### M1 — The Spotify truth layer (Weeks 1–2)

Goal: turn Jared's one-shot CSV research into a persistent, correctly-timestamped
time series with real artist identity. **No new platforms until this is done.**

**M1.1 Playlist registry → `data/playlists.yaml`.** Port the 627 playlist URLs
currently reachable only via Google Doc
`1EnzaxywZfcK8-uvaUhpg5uyWwEtvSnTK_PdALdOB5ic`. Keep
`scripts/syncSpotifyPlaylistRegistry.ts` as an *import* command that writes the
YAML and shows a diff for human commit — not a runtime fetch.
*Verify:* `pnpm sync:playlists --dry-run` prints an empty diff against the
committed YAML.

**M1.2 Fix playlist truncation.** The embed page returns ~82 tracks/playlist,
which is truncation, not the real contents. Try official
`GET /v1/playlists/{id}/tracks` with pagination under `client_credentials`
first (see V2); fall back to the existing embed parser when it 403s or 404s.
Record which path produced each result in `CollectorRun.collector`.
*Verify:* for 5 known playlists, collected track count matches the count shown
in the Spotify UI ±2.

**M1.3 Capture and persist Spotify artist IDs.** `spotifyTrackPage.ts:56`
already returns `artistId` and discards it. Write it to `ArtistIdentity`
(`platform=SPOTIFY`, `method=EXACT_ID`). Extend the parser to return **all**
artists on the track with IDs and a `isPrimary` flag, not just `firstArtist`.
This alone fixes the 1,484 rows currently unclassifiable because they are
featured artists.
*Verify:* new unit test on a captured HTML fixture asserts every artist ID; zero
`ArtistIdentity` rows with `method=NAME_MATCH` from this collector.

**M1.4 Move the parsers behind a versioned, fixture-tested layer.**
`packages/core/src/parsers/spotifyTrackPage.ts` and `spotifyEmbed.ts`. Commit
real captured HTML to `packages/core/test/fixtures/`. Add the currently-missing
test for `findPlaycount` — it is the most load-bearing and most brittle parser in
the codebase (base64 decode + unbounded recursive object walk) and has **zero
tests**. Add a depth limit of 12 and a visited-set cycle guard while you are
there. Every parser must throw a typed `ShapeChangedError` (not a generic
`Error`) so the circuit breaker in M2 can distinguish "Spotify changed their
frontend" from "one bad track."

**M1.5 Daily playcount snapshots → `Observation`.** New collector
`services/collector/src/spotify/trackPage.ts`. For every track of every
`MONITORED`/`CANDIDATE` artist: fetch, write **one `Observation` row** with
`metric=spotify.track.playcount`, `valueKind=COUNTER`,
`observedAt = <the response timestamp>`. Delete the permanent JSON cache
(`reports/*-cache.json`) entirely — replace with a `fetchedAt`-bearing HTTP cache
with a 20-hour TTL. `playcount` is absent on ~49% of tracks; record that as
`metric=spotify.track.playcount.unavailable` with `valueFloat=1` so we can track
coverage over time rather than confusing "no data" with "zero."
*Verify:* run twice within an hour → the second run writes new `Observation`
rows with distinct `observedAt` and does **not** re-emit stale numbers. This is
the direct regression test for the caching bug.

**M1.6 The rollup job.** `packages/core/src/rollup.ts` per §5.2 rules, driven by
`services/collector/src/runtime/rollupJob.ts`. Pure function, exhaustively unit
tested: missing days → null (not zero), counter regression → null + anomaly,
elapsed-time normalisation, multiple observations in one day → last wins.
*Verify:* a golden test with a hand-built 21-day series covering gaps,
regressions, and double-scrapes.

**M1.7 Signing evidence v2.** `packages/core/src/signing/`.
- Vendored `data/signing-rules.yaml`: `hard[]`, `soft[]`, `keep[]`,
  `negative[]`, each term with `{term, tier, note}` and a top-level
  `version`. Import once from Google Doc
  `1-jGlptMyIz82F9WhGsVgyjD_tNWPpCWVYw6TBmgd3Vw`, then hand-curate.
- **Fix the two known false-positive classes.** (a) Substring collisions: the
  term `Young` currently matches `1000 Rabbits` → `LIKELY_SIGNED`. Require
  word-boundary matches and a minimum term length of 4, and blocklist
  single-word generic terms. (b) The name-match rule: 932 of 954 "unsigned"
  verdicts come from "artist name appears in the P-line," which passed
  `2026 10LEC6 - Grand Musique Management` as unsigned. Add a `negative[]` rule —
  if the copyright string also contains
  `Management|Records|Recordings|Ltd|Inc|LLC|GmbH|Music Group|Entertainment|
  Publishing`, the name match is downgraded to `AMBIGUOUS`, not `SELF_RELEASED`.
- **Never generalize one album's copyright across a catalog.** Current code picks
  one "representative track" per artist and applies it to everything, which is
  why the evidence CSV is internally inconsistent. Store one
  `SigningEvidence` row per *album*, with `subjectRef = albumId`.
- Derived verdict: `packages/core/src/signing/verdict.ts` aggregates all evidence
  for an artist → `{verdict, confidence, reasons[]}`. Recency-weighted; the most
  recent release dominates (an artist signed last month is signed, whatever their
  2019 self-releases say).
- Prefer official `GET /v1/albums/{id}` → `copyrights[]` over scraping when the
  app is unblocked (V3). Copyright extraction is already 99.99% reliable and is
  the half of the pipeline we can make fully sanctioned.

**M1.8 Delete `lib/unsignedClassifier.ts`.** It is a 13-term toy, wired into the
UI, that marks any unrecognised indie label as unsigned. Two divergent
classifiers is worse than one. Replace all call sites with M1.7.

**M1.9 Ground-truth label set.** Jared hand-labels **300 artists** sampled
stratified across the current three verdicts (100 each) as
`SIGNED | UNSIGNED | UNCLEAR`. Store as `data/labels/signing-2026-08.csv`.
This is the only way to know if any of this works.
*Gate metric:* on the labelled set, the derived verdict must reach
**≥0.90 precision on `SELF_RELEASED`** (we must not waste A&R time on signed
artists) at **≥0.45 recall**, with `AMBIGUOUS` allowed to absorb the rest.
Report a confusion matrix in `pnpm eval:signing`.

**Gate M1:** 14 consecutive nights of automated collection with ≥95% run success;
`MetricDaily.velocity` populated and non-null for ≥60% of monitored tracks; every
artist joined by Spotify ID not name; signing precision gate met.

> **Reality check for planning:** velocity is a differenced quantity, so there is
> **no usable momentum signal until ~14 days of history exist.** M1 must start on
> day 1 and the collector must run nightly from that day. Everything downstream
> is blocked on wall-clock time, not engineering time. This is the critical path.

---

### M2 — Collector platform (Weeks 3–4)

Goal: an ingestion substrate that survives contact with anti-bot systems. Today's
collectors use one static self-identifying User-Agent
(`"AuRa/0.1 (+local A&R research tool)"`) at concurrency 8, with no proxy, no
retry in the library path, and no circuit breaker. That will not survive.

**M2.1 Queue.** BullMQ on Redis. One queue per collector, per-queue concurrency,
`attempts: 5`, exponential backoff with full jitter, dead-letter queue. Every job
is idempotent on `(collector, subjectId, dayBucket)`.

**M2.2 Browser + proxy pool.** `services/collector/src/browser/`.
Playwright Chromium, residential proxies (start: one provider, ~$300/mo budget),
one browser context per `CollectorAccount`, persisted storage state, consistent
per-account fingerprint (UA, viewport, locale, timezone matched to the proxy's
geo). Pace requests with a token bucket plus log-normal jitter — never a fixed
`sleep`. Fixed intervals are themselves a detectable fingerprint.

**M2.3 Account lease manager.** `leaseAccount(platform, capability)` →
atomically picks a `HEALTHY` account under its `dailyBudget`, marks it in use,
returns a release handle. Detect challenges (CAPTCHA, checkpoint, login wall) →
set `CHALLENGED`, `cooldownTill = now + 24h`, alert. Warming schedule for new
accounts: 7 days of light, human-paced read-only activity before real work.

**M2.4 Circuit breaker + block tripwire.** Per collector: if the rolling 30-run
`BLOCKED` rate exceeds 20%, or any `ShapeChangedError` occurs, open the circuit,
stop the queue, and page. Log `blockSignal` on every run. This is the
instrumentation that answers D4 empirically — see the §9.4 tripwire.

**M2.5 Raw payload archive.** Every response body → object store (MinIO locally,
S3 in cloud) at `raw/{collector}/{yyyy-mm-dd}/{runId}/{subjectId}.json.gz`, with
`Observation.rawKey` pointing at it. 30-day retention. When a parser breaks, we
reparse history instead of losing a week. This has already cost us once — the
`NOT_EXPOSED` half of the stream data has no recoverable evidence of *why*.

**M2.6 Observability.** Structured JSON logs, a `/metrics` Prometheus endpoint,
and one Grafana dashboard: runs by status, block rate by collector, account
health, observation volume by metric, rollup coverage %, p95 fetch latency.

**Gate M2:** kill a proxy, ban an account, and corrupt a payload mid-run; the
system degrades, retries, opens the right circuit, and loses zero already-written
observations. Reparse a day from the raw archive and produce byte-identical
`Observation` rows.

---

### M3 — Instagram: engagement depth and the tastemaker graph (Weeks 5–6)

This is the alpha. Nothing else we build is differentiated; this is.

**M3.1 Seed `data/tastemakers.yaml`.** Jared's job, and the highest-leverage
non-engineering task in the project: **250 accounts minimum** — major-label A&Rs,
respected indie A&Rs, managers, archive pages, micro-influencer tastemakers —
each with `{platform, handle, tier, weight, employer, note}`. Aura's entire
differentiation is the quality of this list. Budget real time for it and treat it
as a living asset with an owner.

**M3.2 Profile + post collector.** For each monitored artist IG account: follower
count, following count, post count, verified, private, bio text, external URL,
and the last 12 posts with like/comment counts and timestamps. Public pages only
in `PUBLIC_ONLY` mode.

**M3.3 Engagement-depth features.** `packages/core/src/features/engagement.ts`,
pure:
- `engagementRate = mean(likes + comments) / followers`
- `commentRatio = comments / likes` — the superfan proxy (T1). Commenting costs
  more than liking; a high ratio means a community, not a passive audience.
- `postCadence`, `cadenceRegularity` (stddev of inter-post gaps)
- `saveProxy` — where available
- `botSuspicion` — high follower count with an anomalously low engagement rate is
  purchased audience. Feeds a gate, not a score.

**M3.4 The tastemaker following sweep** — implement exactly as specified in §5.3.
Sweep tastemakers' *following* lists, not artists' followers. Derive:
- `newTastemakerFollows(artistId, window)` — count and summed weight of
  `FollowEdge` rows with `firstSeenAt` in the window
- `tastemakerStock(artistId)` — total live edges, for the lateness penalty (T3)
- `tastemakerUnfollows(artistId, window)` — `lostAt` in window, a negative
- `firstMoverBonus` — weight of the *earliest* tastemaker to follow, decayed by
  how long ago. Being followed first by a T1 A&R is a stronger signal than being
  followed 40th.
- **Discovery**: unknown followees → new `CANDIDATE` artists.

**M3.5 Contact extraction from bios.** `packages/core/src/contacts/`. Pure
extractors over bio text and link-in-bio pages (Linktree, Beacons, Komi,
Later.bio): email regex plus obfuscation handling (`name (at) domain (dot) com`),
role inference from proximity keywords (`mgmt`, `management`, `booking`, `press`,
`inquiries`, `for features`), and phone extraction. Also fetch the artist's
website contact page and YouTube About when linked. Write `ContactCandidate` with
per-source confidence. **Validation is syntax + MX record only.** Never send a
probe email; that is both detectable and a spam-reputation risk. `Rostr` is not
scraped — it is a paid product with real enforcement and no defensible access
argument; we buy a seat or we do without.

**Gate M3:** 250 tastemakers swept nightly; `FollowEdge` populated with
`firstSeenAt` accurate to the day; ≥5 novel artist discoveries per week arriving
solely from the sweep; contact found for ≥40% of a 100-artist sample, spot-checked
at ≥90% correctness by Jared.

---

### M4 — TikTok: the sound layer (Weeks 7–8)

**M4.1 Account + post collector.** Profile stats, recent post stats.

**M4.2 Sound/music page collector.** For each artist's tracks, resolve the TikTok
`music_id` and collect the video count plus a *sample of the creators* using it.
The creator sample is the point — see D-note under §5.3.

**M4.3 Sound-velocity features.** `packages/core/src/features/sound.ts`:
- `soundVelocity` — `delta1d` of `tiktok.sound.videoCount`
- `creatorQualityWeighted` — Σ over sampled creators of
  `log1p(followerCt) × tierWeight`
- `farmSuspicion` — many creators with near-zero followers, near-identical post
  times, or duplicated captions. Feeds a gate. Directly addresses the bot-farm
  concern in the meeting notes: a coordinated sound-push campaign must read as
  *suppression*, not as buzz.

**M4.4 Cross-platform translation (T1/T2).**
`packages/core/src/features/translation.ts`. For each artist with ≥21 days of
both series, compute the cross-correlation of `soundVelocity` against
`spotify.track.playcount` velocity at lags 0–14 days. Emit
`{bestLag, peakCorrelation, translationRatio}`. `translationRatio` =
Spotify stream delta per TikTok post over the window.
**Low ratio with high sound velocity is a penalty, not a bonus** — that is T2,
encoded. Also aggregate `bestLag` across the whole cohort weekly; if the median
lag is not positive with TikTok leading, T1 is falsified and §8 weights must be
revisited. Report it either way.

**Gate M4:** sound velocity flowing for ≥70% of monitored artists' primary
tracks; translation computed for every artist with sufficient history; the
cohort-wide lag distribution published in the weekly report.

---

### M5 — Scoring v3, threshold, and backtest (Week 9)

Delete the current `lib/scoring.ts` weights and absolute thresholds (D8).

**M5.1 Cohorts.** `packages/core/src/cohorts.ts`. Cohort =
`followerBucket × genreFamily`, buckets `[0-1k, 1k-10k, 10k-100k, 100k-1M, 1M+]`.
Recompute weekly. All z-scores are **within cohort**. This is the fix for "what
thresholds work for small indie vs major label artists" — the answer is: none,
so stop using absolute thresholds.

**M5.2 Components.** Each returns `{raw, z, weighted, reasons[]}`:

| Component | Weight | Inputs |
|---|---|---|
| `momentum` | 0.30 | Spotify stream velocity + acceleration, monthly-listener growth, follower growth |
| `translation` | 0.20 | `translationRatio`, `peakCorrelation` (T1/T2) |
| `tastemaker` | 0.25 | `newTastemakerFollows` (weighted), `firstMoverBonus`, minus lateness penalty on `tastemakerStock` (T3) |
| `engagementDepth` | 0.15 | `commentRatio`, `engagementRate` vs cohort |
| `soundVelocity` | 0.10 | `creatorQualityWeighted` velocity |

Weights live in `data/scoring/v3.yaml`, not in code. Every score change bumps
`scoreVersion`; `CandidateScore` rows are immutable so historical decisions stay
explicable.

**M5.3 Gates (multiplicative, 0 or 1).** A gate at 0 zeroes the total, and the
reason is recorded. `notSigned` (verdict ∉ {MAJOR, INDIE_LABEL}), `notAI`
(§8.5 below threshold), `notFarmed` (`farmSuspicion` below threshold),
`notBotAudience`, `minEvidence` (≥3 of 5 components have real data — this is what
stops a single noisy signal from surfacing an artist), `notSuppressed`
(`v_eligible_artist`).

**M5.4 Dynamic threshold.** `packages/core/src/threshold.ts`. The user-facing
knob is **not** a raw score. It is:
- `sensitivity` — target percentile within cohort, default **97th**
- `minEvidence` — default 3 of 5
- `maxSurfacedPerWeek` — default **15**, a hard cap

Selection: eligible artists, gates passed, above the cohort percentile, ranked by
total, truncated at the cap. The cap is the product (§1) — an A&R who gets 200
names ignores all of them. Also apply a `cooloffDays = 21` so the same artist is
not re-surfaced weekly without a materially higher score.

**M5.5 Anomaly detection.** `packages/core/src/anomaly.ts`, rewritten: robust
z-score using median/MAD over a trailing 28-day window (not mean/stddev — one
viral day destroys a stddev baseline), plus a one-sided CUSUM for sustained
regime change. Two detectors, both interpretable. No ARIMA, no Prophet, no
changepoint libraries in the beta.

**M5.6 Backtest harness.** `pnpm eval:score`. Replays `Observation` history
through scoring at version V for date D and reports what *would* have surfaced.
Metrics: `precision@15` against Jared's judgement labels, surfaced-count
stability, and component contribution breakdown.

> **Be honest about validation.** We cannot retro-backtest momentum: Spotify
> exposes only a lifetime counter, so history before our first snapshot is
> unrecoverable. There is no way to buy our way out of this. Therefore:
> (a) forward-test from the M1 start date, and (b) the beta's credibility rests
> on Jared's blind human evaluation — he scores each week's surfaced artists
> `WOULD_TAKE_MEETING | MAYBE | NO` **before** seeing the scores, interleaved with
> 5 random eligible artists as a control. If we cannot beat random by a wide
> margin on a blind test, we do not have a product, and I would rather know that
> in week 9 than after the demo.

**Gate M5:** blind eval over 3 weekly batches, `precision@15 ≥ 0.5`
(`WOULD_TAKE_MEETING`), and control artists scoring materially lower. Every
surfaced artist has a complete, readable explanation chain.

---

### M6 — Report, workflow, and outreach (Week 10)

**M6.1 Stateful A&R research workflow.** The "stateful workflow" from the notes,
made concrete. `Artist.universeState` plus an explicit `OutreachThread` state
machine:

```
DISCOVERED → SCREENED → SURFACED → ACCEPTED → CONTACT_FOUND
  → OUTREACH_DRAFTED → OUTREACH_SENT → REPLIED → CALL_SCHEDULED → CLOSED_{WON,LOST}
                                    ↘ REJECTED → Suppression(PASSED)
```

Transitions are append-only rows in `OutreachEvent` (actor, from, to, at, note).
The state machine lives in `packages/core/src/workflow.ts` as a pure transition
table with an exhaustive test; illegal transitions throw. Every A&R action in the
UI is a transition, so the funnel is measurable end to end.

**M6.2 Weekly report.** `services/hub/src/report/`. Renders the ≤15 surfaced
artists to HTML email + PDF: score, cohort percentile, the reason chain, sparkline
charts, contact info, one-click accept/reject links (signed, expiring tokens).
Scheduled Monday 07:00 in the recipient's timezone. Includes a "what we
suppressed and why" summary line — that transparency *is* the pitch.

**M6.3 Outreach drafting — human-in-the-loop, and that is final.** The system
drafts; a human sends. The notes ask for an agent that "cannot sound like an AI"
and books calls autonomously. I am descoping autonomous sending for the beta, for
three reasons: an AI that misrepresents itself as human in commercial outreach is
squarely in scope for FTC deception rules and several state disclosure laws; a
single bad automated email to an artist's manager burns Jared's professional
reputation, which is the actual asset this company is built on; and deliverability
for cold automated mail from a new domain is poor enough that the feature would
underperform a human anyway. Beta ships: a drafted message in the A&R's voice
(few-shot on samples Jared provides), editable, sent from *their* mail client via
a `mailto:`/draft handoff. Calendar scheduling is a link to Jared's real booking
page. Revisit autonomous send after the beta, with counsel.

**Gate M6:** a full loop executed for 10 real artists — surfaced, accepted,
contact found, message drafted, sent by a human, state advanced — with the funnel
visible in the UI.

---

### M7 — Packaging: encrypted, containerized beta (Week 11)

**M7.1 Split the deployables.** `ops/Dockerfile.web` (multi-stage, distroless,
non-root, no dev deps, no collector code, no secrets) and
`ops/Dockerfile.collector` (never distributed).
*Verify:* a CI step greps the web image filesystem for `CollectorAccount`,
`playwright`, proxy config, and any file under `services/collector/`. Non-empty
match fails the build. This is the guardrail behind D3.

**M7.2 Snapshot bundle.** `services/hub/src/snapshot/`. Produces a customer
bundle: `Artist`, `ArtistIdentity`, `MetricDaily` (rollups only — no raw
observations, no `FollowEdge`, no `CollectorRun`, no bot metadata),
`CandidateScore`, `ContactCandidate`, and rendered reports, as a compressed
Postgres COPY set plus a `manifest.json` (bundle id, generated-at, row counts,
`scoreVersion`, expiry).

**M7.3 Encryption and licensing.**
- Bundle is encrypted with **age** to the recipient's public key, and signed with
  **minisign**; the container verifies the signature before loading and refuses a
  bundle whose signature or expiry fails.
- Per-recipient bundles with a hard `expiresAt` (30 days). Expired bundle → the
  app shows a read-only "license expired" state.
- **Be straight with ourselves about what this does and does not do:** a customer
  running a container on their own hardware can extract any data the container can
  read. Encryption protects the bundle in transit and at rest, gates access to
  paying evaluators, and enforces expiry. It is **not** a defence against a
  determined recipient, and we should not tell anyone it is. The real protection
  is D3 — the collectors, the bot pool, the tastemaker registry weights, and the
  raw graph never leave our cloud. Ship rollups and scores, never the substrate.
- Do not obfuscate the JS. It costs real debugging ability and buys nothing
  against anyone capable of extracting the Postgres volume.

**M7.4 One-command install.** `docker compose up` from a directory containing
`aura-beta.tar`, `bundle.age`, and the recipient's key. First run initializes
Postgres, verifies, loads, and opens the dashboard. Target: under 5 minutes on a
clean machine, no toolchain, no terminal knowledge beyond one command. Write
`ops/BETA_INSTALL.md` for a non-technical recipient and test it on someone who
has never seen the project.

**Gate M7:** a machine with only Docker installed goes from tarball to a working
dashboard in <5 minutes; the web image contains no collector code or credentials;
a tampered bundle is rejected; an expired bundle degrades gracefully.

---

### M8 — Hardening and demo rehearsal (Week 12)

Freeze features. Fix only bugs. Run the collector for the full week untouched and
measure uptime. Do a full dress rehearsal of the demo with Jared driving and me
silent — if he cannot explain a surfaced artist's reason chain unaided, the
explanation UI is wrong, not Jared. Prepare a fallback recorded demo and a frozen
snapshot bundle in case live collection is blocked on the day.

**Gate M8:** 7 days of unattended collection at ≥95% run success; two consecutive
weekly reports generated and delivered with zero manual intervention.

---

## 7. Verification tasks (do these in week 1; they change the plan)

These are unknowns that materially affect scope. Assign, timebox to one day each,
and write findings into `docs/findings/`.

| ID | Question | Method | Impacts |
|---|---|---|---|
| V1 | Is our Spotify dev app restricted, or is the whole `client_credentials` tier now stripped? `/v1/artists/{id}` returns no `followers`/`popularity`/`genres`; `top-tracks` 403s. | Create a **second, fresh** app on a different account and diff the responses. That isolates app-level restriction from platform-wide policy. | If app-level: fix the app, gain a sanctioned path. If platform-wide: scraping is the only option and M2 hardening becomes urgent. |
| V2 | Does `GET /v1/playlists/{id}/tracks` work for editorial `37i9dQZF1D*` playlists under `client_credentials`? | Direct test on 5 editorial playlists. | Determines whether M1.2 fixes truncation cheaply or needs a scraped path. |
| V3 | Does `GET /v1/albums/{id}` return `copyrights[]` for us? | Direct test using album IDs already in the cache. | Makes the 99.99%-reliable half of the signing pipeline fully sanctioned. |
| V4 | Does `open.spotify.com/artist/{id}` expose `monthlyListeners` in `initialState`? | Fetch and inspect 10 artist pages. | Monthly listeners is the single best Spotify health metric and is currently manual entry. |
| V5 | What is the real block threshold on `open.spotify.com/track/*`? Concurrency is set to 1 in the streams script and 8 in the playlist script — someone was already getting throttled. | Ramp concurrency 1→16 from one IP, record first 429/403. | Sizes the proxy budget and the nightly collection window. |
| V6 | Can we enumerate a public IG account's *following* list reliably without login, and at what page depth? | Manual probe on 5 public accounts. | Determines whether the §5.3 sweep works in `PUBLIC_ONLY` mode. **If it does not, D10 needs revisiting and the alpha is at risk — escalate immediately.** |
| V7 | Can TikTok `music_id` be resolved from a Spotify track reliably? | Test 20 known tracks. | Gates M4 entirely. |
| V8 | How many hard/soft/keep terms are actually in the exclusion doc? Unknowable from the repo. | Open the doc; commit the YAML. | M1.7. |

---

## 8. Feature and scoring specifications

Detailed component math lives with the code in `packages/core/src/features/*.ts`,
each with a header comment stating inputs, formula, null-handling, and the thesis
it tests. Non-obvious rules:

**8.1 Null propagation.** A missing input never contributes 0. It contributes
nothing and decrements the evidence count. Conflating "no data" with "zero
growth" is how anomaly detectors end up recommending dormant artists.

**8.2 Recency decay.** All windowed features use exponential decay with a 14-day
half-life. A follow from 60 days ago is not news.

**8.3 Lateness penalty (T3).** `tastemaker` component multiplies by
`exp(-tastemakerStock / 12)`. At 12 A&Rs already following, the signal is worth
~37% of its raw value; by 50 it is negligible. Tune the constant after M3.

**8.4 Translation penalty (T2).** If `soundVelocity` z > 1.5 and
`translationRatio` is in the bottom cohort tercile, `translation` goes negative.
TikTok noise that does not convert must actively push an artist *down*.

**8.5 AI-music gate.** `packages/core/src/aiFilter.ts`, metadata heuristics only
(D9): release cadence (>4 releases/month is a strong tell), catalog size versus
account age, absence of any social footprint alongside a large Spotify catalog,
near-duplicate track titles, generic/no-face cover art (perceptual hash cluster
size), zero live dates, distributor patterns common to bulk uploaders. Output
`{score 0..1, reasons[]}`. Gate at 0.6, tuned against 200 hand labels (T4).
Keep it explainable; an unexplainable filter that hides a real artist is worse
than a leaky one.

---

## 9. Risk, legality, and the thing I am overriding

### 9.1 Where we stand legally
Collecting **publicly accessible** data is a defensible position in the US
(*hiQ v. LinkedIn*; *Van Buren* narrowed CFAA "exceeds authorized access"). It
still breaches platform ToS, which means the enforceable consequence is account
and IP termination — a reliability problem we design around, not a lawsuit.

### 9.2 Where the risk changes character
Two things move us from "ToS breach" to genuine legal exposure:
1. **Creating accounts under false pretenses and using them to follow artists in
   order to read content behind a privacy setting.** That is circumventing an
   access control by deception. Meta has litigated this repeatedly and
   successfully (*Meta v. BrandTotal*, *Meta v. Bright Data*), and it is the
   fact pattern most likely to be read as unauthorized access rather than public
   collection. It also implicates GDPR/CCPA for any EU or California individual
   whose non-public data we store.
2. **Redistributing collected data commercially**, which is what a paid product
   does by definition, and which removes the "internal research" characterization
   that makes public scraping most defensible.

### 9.3 My recommendation, overriding the stated preference (D10)
You asked for a full bot pool that follows artists and A&Rs to reach private
accounts. I am building the capability and shipping it **disabled**, and here is
why I think that is the right call commercially, not just legally:

- **The signal barely needs it.** An artist trying to get discovered keeps their
  account public. More importantly, the §5.3 design sweeps *tastemakers' following
  lists*, and following lists are public on public accounts. We get the crown-jewel
  signal without touching a single private profile.
- **The buyer is a major label.** Universal, Sony, and Warner have large legal
  departments and existing litigation postures on scraping. "We access private
  Instagram accounts using fake accounts" is a diligence answer that kills an
  acquisition or a licensing deal. The feature that seems like alpha is a
  liability discount at exit.
- **It is the fastest way to lose the account pool.** Follow actions from new
  accounts are the single most reliably detected automation behavior on Instagram.
  Turning it on early risks the infrastructure the *public* collection depends on.

So: `CollectorAccount.capability` defaults to `PUBLIC_ONLY`. Flipping any account
to `FOLLOW_TO_ACCESS` requires (a) V6 having shown the public path is genuinely
insufficient, (b) written sign-off from both founders recorded in
`docs/decisions/`, and (c) counsel review before a paying customer exists. I will
build it so the switch is one field. I will not flip it unilaterally, and I would
advise against flipping it before the beta.

If V6 comes back negative and the public path truly does not work, escalate to me
immediately — that materially changes the product and I would rather redesign the
signal than take that risk quietly.

### 9.4 Block tripwire → device farm (D4)
Move to Android device capture when **any** of: `BLOCKED` rate >20% sustained
over 3 days on a platform; >30% of accounts `CHALLENGED` in a week; or proxy spend
>$1,500/mo without meeting collection SLAs. At that point, spike a 3-device ADB
rig with mitmproxy capture for TikTok/IG mobile endpoints, behind the same
`Observation` contract, so nothing downstream changes. Budget 3 weeks. The
`Observation`/`contracts` boundary exists precisely so this swap is invisible to
scoring.

### 9.5 Secrets and data handling
SOPS + age, keys never in git, `.env` stays gitignored. Bot credentials in the
secret store with `credentialRef` pointers only. Raw payload archive is
30-day retention. A documented deletion path for any individual's data on
request, and a hard rule: **no scraping of minors' accounts** — add an
age-signal heuristic to the suppression rules. Personal contact data is
processed for business outreach only, never resold, never bulk-exported by
customers (the snapshot bundle deliberately excludes bulk contact export).

### 9.6 Other risks
| Risk | Mitigation |
|---|---|
| Spotify changes the `initialState` blob and all history stops | Typed `ShapeChangedError` + circuit breaker + raw archive for reparse (M2.4/M2.5) |
| 14-day cold start delays everything | M1 collector starts day 1, before the platform is finished |
| Jared's labelling and tastemaker list is the bottleneck | Both are on the critical path and named as his deliverables in M1.9 and M3.1; track them as milestones, not favours |
| Scoring surfaces plausible-looking garbage and we can't tell | Blind human eval with a random control (M5.6). Non-negotiable gate. |
| Only 51% playcount coverage caps momentum quality | Track coverage as a first-class metric; V4 monthly listeners as a second momentum source |

---

## 10. Definition of done for the beta

1. Clean clone → running full stack in one command; CI green on `main`.
2. Nightly collection across Spotify, Instagram, and TikTok at ≥95% run success
   for 7 unattended days.
3. ≥10,000 artists in the universe, every one keyed by platform ID; suppression
   respected everywhere via `v_eligible_artist`.
4. ≥28 days of correctly-timestamped observation history with velocity and
   acceleration derived by us.
5. Signing verdict at ≥0.90 precision / ≥0.45 recall on 300 hand labels.
6. ≥250 tastemakers swept nightly; `FollowEdge` history with accurate
   `firstSeenAt`; novel discoveries arriving from the sweep.
7. Weekly report auto-delivered, ≤15 artists, every one with a complete reason
   chain and contact info.
8. `precision@15 ≥ 0.5` on Jared's blind eval, beating the random control.
9. Encrypted, signed, expiring container installs in <5 minutes on a Docker-only
   machine and contains no collector code or credentials.
10. `ARCHITECTURE.md`, `README.md`, and `AGENTS.md` describe what actually exists.

---

## 11. Open questions (carried forward, owners assigned)

| Q | Owner | Needed by |
|---|---|---|
| Define "projected success" numerically — what outcome are we predicting? Chart entry? Label signing? Streams at T+180? Without a target we are tuning a score against vibes. | Jared + CTO | M5 |
| Pricing and what the buyer's current research team costs, to size the "cheaper" pitch | Jared | M8 |
| Do we buy a Rostr seat for contact data rather than working around it? | Jared | M6 |
| Reddit and Discord as engagement sources — real signal or noise? | CTO | post-beta |
| Manager-graph density as a success proxy (T6) | CTO | post-beta |
| Audio-quality/production-spend features (T5, deferred by D9) | CTO | post-beta |
