# Aura product plan

This is the only TODO list for Aura.

## Product goal

Aura should give an A&R team a short, credible list of unsigned artists whose audience is growing now.

The first useful version does one thing well: it turns daily Spotify track playcounts into an artist momentum ranking. It does not need every platform, a large infrastructure layer, or a polished delivery workflow to prove that this is valuable.

## Current state

The repository now has:

- Postgres migrations for artists, exact identities, tracks, and artist credits
- Spotify playlist ingestion that builds a persistent track universe
- append-only playcount observations timestamped when the response is received
- daily rollup and Spotify momentum score writers
- a daily command that runs collection, rollups, and scoring in order
- a dashboard that labels the first score as provisional and shows its explanation

The remaining gap is operational proof:

- populate the universe from real playlists
- collect on consecutive days so velocity can be calculated
- measure coverage and review the ranked output with label partners

## Rules we will keep

1. Artists are identified by `(platform, externalId)`, never by name.
2. Tracks and their artist credits are stored explicitly.
3. Observations are append-only. A missing value is `null`, not zero.
4. `observedAt` is the time the network response was received.
5. Spotify playcount is cumulative. Daily streams are derived by differencing snapshots.
6. Scores are versioned and explainable.
7. Collection starts sequentially and conservatively. Spotify can rate-limit us; we do not need proxies, account pools, or a queue until the simple collector proves insufficient.
8. Suppression history remains separate from collection history. Suppressed artists stay in the database.

## Now: complete the Spotify product path

### 1. Finalize the data spine

- [x] Add `Track` and `TrackArtist` so every Spotify track can be joined to all credited artists.
- [x] Link track observations and daily rollups to the stored track.
- [x] Store the source observation time used by each daily rollup.
- [x] Allow daily rollups to represent integer counters and floating-point gauges.
- [x] Allow more than one score version for an artist on the same day.
- [x] Enforce append-only observations in Postgres.

**Done when:** Postgres can answer “which observations and daily metrics belong to this artist?” without matching names or parsing external IDs in application code.

### 2. Build the collection universe

- [x] Persist playlist results as artists, artist identities, tracks, and track credits.
- [ ] Record where each track was discovered.
- [x] Make repeated playlist ingestion idempotent.
- [ ] Show how many artists and tracks were added or already known.

**Done when:** importing a configured Spotify playlist creates a stable set of tracks that can be collected again tomorrow.

### 3. Start daily collection

- [x] Collect all persisted tracks attached to candidate or monitored artists.
- [ ] Keep concurrency low and add bounded retry/backoff for `429` and transient failures.
- [x] Record success, failure, and playcount availability for every run.
- [x] Make `pnpm daily` run the collection path without requiring track IDs.

**Done when:** the same track set receives fresh observations on consecutive days without stale cache data.

### 4. Persist daily metrics

- [x] Read track observations, run the existing rollup logic, and upsert `MetricDaily` rows.
- [x] Preserve gaps as `null` and reject negative counter deltas.
- [x] Make rerunning a day idempotent without changing raw observations.
- [ ] Report collection and rollup coverage.

**Done when:** two valid daily snapshots produce a stored playcount delta and normalized velocity.

### 5. Produce the first real score

- [x] Aggregate track velocity to each credited artist, with a documented rule for primary and featured credits.
- [x] Rank artists relative to the currently monitored population.
- [x] Persist a versioned Spotify-only score with its inputs and a plain-language explanation.
- [x] Remove seeded scores from normal product data.
- [x] Display whether a score is provisional because history is short or coverage is incomplete.

The first score should stay simple. Use observed Spotify momentum and a population percentile. Do not add invented TikTok or Instagram values, fixed “viral” thresholds, machine learning, or genre cohorts before the dataset supports them.

**Done when:** a dashboard score can be traced back to real observations and reproduced from Postgres.

### 6. Prove reliability and usefulness

- [ ] Run collection unattended for 14 consecutive days.
- [ ] Reach at least 90% daily observation coverage for the active track set.
- [ ] Review the top 15 artists each week with the label partners.
- [ ] Record `INTERESTING`, `MAYBE`, or `NO` before changing score weights.
- [ ] Compare the ranked list with a random eligible sample.

**Product gate:** label partners consistently prefer the ranked list to the random sample, and every recommendation has enough evidence to explain why it appeared.

## Later, after the Spotify gate

These are possible product expansions, not current TODOs:

- signing classification evaluation and automated evidence collection
- Instagram engagement and tastemaker-follow signals
- TikTok sound usage and cross-platform conversion
- contact discovery and outreach workflow
- queues, proxy pools, browser account management, and raw payload archives
- customer snapshots, encrypted packaging, reports, and email delivery
- AI-generated music filtering

We add one of these only when the Spotify product path is operating and the next customer decision is clear.

## Open product decisions

- What action should a good Aura recommendation cause: a meeting, an outreach message, or a signing review?
- How should featured artists share track momentum with the primary artist?
- How many artists can the label team review well each week?
- What minimum history should move a score from provisional to trusted?

Until these are answered, defaults belong in the score explanation rather than being presented as facts.
