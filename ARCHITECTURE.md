# Aura — System Architecture

**Read `PLAN.md` first.** It holds the build plan, the decision log, and the
milestone gates. This document describes *shape*: how the pieces fit, why the
boundaries sit where they do, and what is deliberately excluded.

This file describes the **target** architecture (the beta). Where today's code
differs, it is marked ⚠️ **not built yet**. Nothing in this file is aspirational
hand-waving — if it is not built, it says so.

---

## 1. The one-sentence version

Append-only observations flow in from platform collectors, get rolled up into
per-day velocity series, get combined into cohort-relative component scores behind
hard gates, and a hard-capped handful of artists per week cross a dynamic
threshold into a report.

## 2. Why the system is split the way it is

Three boundaries carry all the design weight.

**Boundary 1 — collectors never run on customer hardware.**
The beta ships to a third party. If collectors shipped with it, so would bot
credentials, proxy configuration, and the tastemaker registry — the entire moat,
handed over in a tarball. So: collectors and the raw graph live in our cloud; the
customer gets a signed, encrypted, expiring snapshot of *derived* data.
(`PLAN.md` D3, M7.)

**Boundary 2 — raw data is append-only and derived data is disposable.**
`Observation` rows are never updated or deleted. Everything else — rollups,
scores, verdicts — can be recomputed from them and from the raw payload archive.
This is what lets us change scoring or fix a parser without losing history. The
predecessor design violated this (a permanent cache plus a `new Date()` timestamp
at write time), which silently invalidated day-over-day math.

**Boundary 3 — `packages/core` is pure.**
No `@prisma/client`, no `fetch`, no `fs`. It takes plain objects and returns plain
objects, enforced by a lint rule. Consequence: scoring and anomaly detection are
unit-testable and replayable offline, which is the only reason the backtest
harness can exist.

## 3. Component map

```
                          OUR CLOUD                      │   CUSTOMER
                                                         │
  ┌──────────────┐   leases   ┌──────────────────┐       │
  │ CollectorAcct│◄───────────│                  │       │
  │  + proxies   │            │  services/       │       │
  └──────────────┘            │  collector       │       │
                              │  (BullMQ+PW)     │       │
  spotify / tiktok / instagram│                  │       │
        ▲                     └────────┬─────────┘       │
        │ HTTP                         │                  │
        └──────────────────────────────┤ Observation      │
                                       │ (append-only)    │
   ┌───────────────┐                   ▼                  │
   │ raw payload   │◄────────┬──────────────────┐        │
   │ archive (S3)  │         │   Postgres 16    │        │
   └───────────────┘         └────────┬─────────┘        │
                                      │                   │
                       ┌──────────────┴──────────────┐   │
                       │ packages/core  (PURE)       │   │
                       │  rollup → features →        │   │
                       │  cohorts → score → gates →  │   │
                       │  threshold → anomaly        │   │
                       └──────────────┬──────────────┘   │
                                      │                   │
                            ┌─────────▼────────┐          │
                            │  services/hub    │          │
                            │  report+snapshot │          │
                            └─────────┬────────┘          │
                                      │ bundle.age        │
                                      │ (signed, expiring)│
                                      └──────────────────►│  ┌──────────────┐
                                                          │  │ apps/web +   │
                                                          │  │ local PG     │
                                                          │  └──────────────┘
```

## 4. The data pipeline, stage by stage

| Stage | Where | Input → Output |
|---|---|---|
| Discover | `services/collector` | Playlists, tastemaker following sweeps → `Artist`, `ArtistIdentity` |
| Collect | `services/collector` | HTTP/browser → `Observation` (append-only) + raw archive |
| Roll up | `packages/core/rollup` | `Observation` → `MetricDaily` (value, delta, velocity, accel) |
| Feature | `packages/core/features` | `MetricDaily` + graph → component raws |
| Cohort | `packages/core/cohorts` | Population → within-cohort z-scores |
| Score | `packages/core/scoring` | Components × weights × gates → `CandidateScore` |
| Select | `packages/core/threshold` | Percentile + evidence + cap → surfaced set |
| Deliver | `services/hub` | Surfaced set → weekly report, snapshot bundle |

Each stage is independently replayable from the stage before it.

## 5. Identity: the constraint everything rests on

```
ArtistIdentity  @@unique([platform, externalId])
```

Artists are joined on `(platform, externalId)` — a Spotify artist ID, an
Instagram user pk, a TikTok `sec_uid`. **Never on a display name.** Name-keyed
identity merges homonyms, splits artists who use stylized names, and cannot
represent an artist who exists on TikTok but not yet on Spotify. `normalizedName`
exists for human search only and is never a join key.

The Spotify track page already returns real artist IDs; capturing them (`PLAN.md`
M1.3) is what converts the existing discovery work into a real entity graph.

## 6. Counters vs gauges

Every metric is declared `COUNTER` (monotonic lifetime total) or `GAUGE`
(point-in-time). The rollup differences counters and takes the last value of
gauges. Mislabelling one silently corrupts velocity, so the declaration lives in
one frozen table in `packages/contracts/src/metrics.ts`.

Spotify's `playcount` is a **lifetime cumulative counter**. There is no daily
stream number available anywhere. Velocity is a quantity *we* derive by snapshotting
daily and differencing — which is why there is no usable momentum signal until
~14 days of history exist, and why the collector must start on day 1.

Three rules that are easy to get wrong and expensive to get wrong:
- A missing prior day yields `delta = null`, **never 0**. Zero is a claim; null is
  an absence. Conflating them turns every collection gap into a fake plateau.
- Velocity normalizes by *actual elapsed hours* between observations, not nominal
  day boundaries. Scrape times drift.
- A decreasing counter yields `null` plus a `COUNTER_REGRESSION` anomaly, never a
  negative delta. Spotify revises playcounts, and one negative delta poisons a
  whole z-score baseline.

## 7. The differentiator: the tastemaker graph

Competitors track volume. We track *who is paying attention, and whether they
only just started*.

The non-obvious design choice: we do **not** enumerate an artist's followers.
That is expensive, throttled, and hopeless at scale. We enumerate the **following
list of every account in the `Tastemaker` registry** — an A&R follows ~2,000
accounts, one cheap paginated sweep. Diffing those sweeps night over night yields:

- **new** tastemaker follows on an artist (the signal)
- cumulative tastemaker count (the *lateness penalty* — if 50 A&Rs already follow,
  we are late, so the score is discounted)
- unfollows (a negative)
- first-mover identity and recency
- **free discovery**: any account a trusted A&R starts following that we have never
  seen becomes a new candidate

This inverts an expensive problem into a cheap one and makes discovery a
by-product of the signal. Direction of traversal is the whole trick.

Sound usage works the same way: `SoundUsage.creatorId` records *who* posted with
an artist's audio, so 10,000 posts from zero-follower accounts reads as a bot farm
(suppression) while 40 posts from 200k-follower creators reads as a hit.

## 8. Scoring shape

Five components, each z-scored **within cohort** (follower bucket × genre family),
weighted from `data/scoring/v3.yaml`, then multiplied by boolean gates:

```
total = Σ (weight_i × z_i)  ×  Π gates
gates = notSigned · notAI · notFarmed · notBotAudience · minEvidence · notSuppressed
```

Absolute thresholds are banned. A universe holding both Bad Bunny and a
900-follower bedroom producer has no meaningful absolute cutoff, which is why the
predecessor's `views >= 50000` rules had to go.

Gates are **multiplicative and explained**: a gate at 0 zeroes the total and
records why. `minEvidence` (≥3 of 5 components have real data) is what stops one
noisy signal from surfacing an artist on its own.

The user-facing knob is a **percentile and a cap**, not a raw score: `sensitivity`
(default 97th percentile in cohort), `minEvidence`, `maxSurfacedPerWeek`
(default 15). The cap is the product — an A&R handed 200 names ignores all of them.

## 9. Suppression: the universe is filtered, never deleted

Persistence constraints ("already reached out", "already signed", "passed",
"snoozed") are `Suppression` rows with an optional expiry. Eligibility is one SQL
view, `v_eligible_artist`, used everywhere. Nothing reimplements the predicate,
and nothing is ever hard-deleted — a passed artist who blows up next year must
still be in the history.

## 10. Failure design

The collector is built on the assumption that it will be blocked.

- Parsers throw a typed `ShapeChangedError`, distinct from a per-item failure, so
  "Spotify changed their frontend" trips a circuit breaker instead of quietly
  logging 5,000 individual errors.
- Every raw response body is archived for 30 days, so a broken parser is fixed and
  *replayed* rather than costing a week of history.
- Per-collector circuit breaker on rolling block rate; per-account budgets,
  cooldowns, and challenge detection.
- Request pacing uses a token bucket with log-normal jitter. Fixed sleep intervals
  are themselves a detectable fingerprint.
- Swapping the collection substrate (headless browser → Android device farm) does
  not touch anything downstream, because everything downstream consumes
  `Observation` rows and nothing else. That boundary is the contingency plan.

## 11. Deliberate exclusions

Excluded on purpose. Do not add these without a decision recorded in `PLAN.md`.

| Excluded | Why |
|---|---|
| Audio embeddings, SAE, disentanglement, "sounds like" search | `PLAN.md` D9. Our alpha is engagement, not audio. Descopes ~6 weeks. The AI-music filter is metadata heuristics only. |
| Autonomous AI outreach and call booking | `PLAN.md` M6.3. The system drafts; a human sends. Legal and reputational exposure outweighs the convenience. |
| ARIMA / Prophet / changepoint libraries | Median/MAD robust z-score plus one-sided CUSUM. Two interpretable detectors beat one unexplainable one. |
| SQLite | Needs BIGINT, window functions, JSONB, concurrent writers. |
| Rostr scraping | Paid product, real enforcement, no defensible access story. Buy a seat or do without. |
| JS obfuscation in the beta container | Costs debuggability, stops nobody who can read a Postgres volume. Protection comes from not shipping the substrate. |

## 12. Current state vs. target

| Area | Today | Target |
|---|---|---|
| DB | SQLite, name-keyed artists | Postgres 16, `(platform, externalId)` |
| Layout | flat `app/ lib/ scripts/` | pnpm monorepo (`PLAN.md` §4) |
| Spotify playlists | ✅ works (embed scrape, ~82 tracks/playlist = truncated) | Official API w/ pagination, embed fallback |
| Copyright text | ✅ extracted at ~99.99% | Same, plus per-album evidence rows |
| Signing verdict | ⚠️ 62% `REVIEW`; 932/954 "unsigned" from one weak name-match rule; rules live in an unversioned Google Doc | Evidence accumulation, vendored YAML rules, ≥0.90 precision on 300 labels |
| Stream velocity | ⚠️ **not built.** Lifetime counter scraped to CSV; permanent cache; fabricated timestamps; `DiscoveryTrackSnapshot` has zero writers | `Observation` → `MetricDaily`, correctly timestamped |
| TikTok / Instagram | ⚠️ **not built.** Manual entry only | Full collectors + tastemaker graph |
| Tastemaker graph | ⚠️ **not built.** This is the alpha. | `Tastemaker` + `FollowEdge` nightly sweeps |
| Scoring | ⚠️ absolute thresholds, fixed weights, no cohorts | Cohort-relative, gated, versioned, backtestable |
| Contacts | ⚠️ empty table | Bio/link-in-bio/website extraction with confidence |
| Collectors | ⚠️ one static self-identifying UA, no proxies, no breaker, no retries in lib path | Queue, proxy pool, account leasing, circuit breaker, raw archive |
| Packaging | ⚠️ none | Encrypted, signed, expiring container |
