# Research Brief: Open Questions for Aura A&R Tool

**Goal:** Provide concrete, implementation-ready answers for the blockers and
future features below. The reader is a technical researcher who will produce a
short report with recommendations, tooling, code examples, and risk notes.

**Project context:**
- Next.js 15 + React Server Actions + Prisma + SQLite.
- Existing Spotify client uses the **client_credentials** flow in `lib/spotify.ts`.
- Provided Spotify app is named `test` (client ID available in local `.env`).
- Current scraper interface is `ScrapedArtistMetrics` in `scrapers/mock.ts`.
- Audio disentanglement should follow the framework in *Evaluating Disentangled
  Representations for Controllable Music Generation* (UPF, 2026).

**Format for each answer:**
1. Bottom-line recommendation.
2. Concrete tools / APIs / libraries.
3. Rough implementation steps or code snippets.
4. Cost, ToS, and legal risks.
5. Suggested first-week experiment to validate.

---

## 1. Spotify Web API — what data is actually available and how to unlock it

**What we observe today:**
- Authentication works and returns a `client_credentials` token.
- `/v1/artists/{id}` returns only `id`, `name`, `images`, `external_urls`, `href`,
  `type`, `uri`. It does **not** return `followers`, `popularity`, or `genres`.
- `/v1/artists/{id}/top-tracks` returns `403 Forbidden`.
- `/v1/search` works and returns the same stripped artist object.

**Questions to answer:**
1. Why is the `test` app returning a stripped artist object? Is this because:
   - the app is in development mode / has not requested extended quota,
   - the Web API product is not enabled in the dashboard,
   - the account is on a restricted/new tier,
   - or the test client ID is tied to a non-Web-API project?
2. What exact steps in the Spotify Developer Dashboard unlock the full public
   artist endpoints (`followers`, `popularity`, `genres`, `top-tracks`)?
3. What is Spotify’s current extended-quota / app-review process, and how long
   does it take?
4. Does a free developer account have access to `album` endpoints with
   `label` / `copyrights` data? If not, what tier or scope is required?
5. Are there any officially allowed ways to get **monthly listeners** or
   **stream counts**, or are those permanently unavailable in the public API?
6. What is the rate-limit and quota profile for the full Web API so we can
   estimate the daily refresh cost for a few hundred artists?

**Success criteria:** A clear checklist to get from the current state to a
fully working `lib/spotify.ts` that returns `followers`, `popularity`, `genres`,
and `top-tracks`.

---

## 2. TikTok and Instagram data — sources and anti-scraping

**Goal:** Feed `MetricSnapshot` rows for `TIKTOK` and `INSTAGRAM` platforms.
Needed fields: followers, total likes, total views, avg recent post views,
avg recent post likes, UGC creates.

**Questions to answer:**
1. What official APIs exist for TikTok and Instagram that expose public artist
   metrics? (TikTok Research API, Instagram Basic Display, Instagram Graph API,
   Meta Content Library, etc.)
2. For a small A&R team with no business verification, which of those APIs can
   actually be obtained quickly and cheaply?
3. If official APIs are insufficient, what are the current best-practice
   scraping approaches (browser automation, mobile API reverse engineering,
   third-party proxy services like Bright Data / ScraperAPI / Apify actors)?
4. What anti-bot measures are TikTok and Instagram deploying now
   (TLS fingerprinting, device attestation, CAPTCHA, rate limits, IP blocks,
   login walls), and how do the common bypasses work in practice?
5. What is the recommended architecture for a **separate** scraping service
   (language, scheduler, proxy rotation, queue, storage) that writes to the same
   `ScrapedArtistMetrics` shape so the main app needs no changes?
6. What is the rough cost per 1,000 artists scraped per day for the cheapest
   reliable option?
7. What is the ToS / legal risk of each approach? Which is defensible for
   internal A&R research vs. commercial redistribution?

**Success criteria:** A recommended scraping or API architecture with a sample
`Dockerfile`/script and a cost estimate for ~500 artists refreshed daily.

---

## 3. Artist contact discovery

**Goal:** Populate the `Contact` model with public emails, booking agents,
managers, labels, and social handles.

**Questions to answer:**
1. Where is artist contact information most often publicly available?
   - Instagram/TikTok bio text and link-in-bio pages (e.g., Linktree).
   - YouTube “About” section / email button.
   - Official website / contact form.
   - PRO databases (ASCAP, BMI, SESAC) and publisher/songwriter pages.
   - Bandcamp, SoundCloud, Linktree, Shopify, Bandsintown.
   - Third-party services: Chartmetric, Songstats, Viberate, Pollen, Spotify
     Songwriter Pages, LinkedIn.
2. Which of these sources have APIs or structured data, and which require
   scraping?
3. Are there reliable enrichment APIs (e.g., Apollo, Hunter.io, Clearbit,
   ContactOut) that work for music-industry contacts? Cost and accuracy?
4. What is the best regex / NLP approach for extracting emails, phones, and
   booking/management mentions from bios and link-in-bio pages?
5. How do we store confidence / source per contact so the A&R user can judge
   reliability?
6. What is the ToS / privacy risk of scraping bio/contact info from public
   profiles, and how can we minimize it (rate limits, no DMs, only public
   pages)?

**Success criteria:** A proposed contact-discovery pipeline with sample code
and a prioritized source list. The output should be a function
`findContacts(artistName, links) -> Contact[]`.

---

## 4. Signed vs. unsigned evidence aggregation

**Goal:** Replace the binary “signed or not” question with an evidence-based
`unsignedStatus` recommendation (UNKNOWN, LIKELY_UNSIGNED, CONFIRMED_UNSIGNED,
LIKELY_SIGNED, CONFIRMED_SIGNED).

**Questions to answer:**
1. What public signals reliably indicate a record deal vs. distribution-only,
   publishing, management, or 360 deal?
2. Which data sources expose those signals?
   - P/C lines on streaming releases.
   - YouTube “Provided to YouTube by” and distributor names.
   - Spotify album `copyrights` / `label` fields (if accessible).
   - PRO affiliation (ASCAP/BMI/SESAC) — what does it actually tell us?
   - Label roster pages, press releases, Wikipedia, MusicBrainz label
     relationships.
   - Distributor names (DistroKid, TuneCore, CD Baby, UnitedMasters) and what
     they imply about independence.
3. Can we build a lightweight classifier that combines these signals into a
   confidence score? What would the feature set and heuristics be?
4. What are common false positives (e.g., self-released artist using DistroKid
   showing up as “distributed by DistroKid” being misread as signed)?
5. Is there a public database or API (MusicBrainz, Discogs, AllMusic,
   Labelgrid) that gives structured label/publisher/copyright info?

**Success criteria:** A decision tree or scoring rubric for `unsignedStatus`
and a list of APIs/scrapers needed to feed it.

---

## 5. Audio parser + Sparse Autoencoder (SAE) disentanglement

**Goal:** Parse artist audio into an embedding space, train an SAE to isolate
controllable musical factors (timbre, structure, genre, tempo, etc.), and use it
for A&R search / sonic similarity.

**Context paper:** *Evaluating Disentangled Representations for Controllable
Music Generation* (UPF, 2026) evaluates structure–timbre disentanglement using
informativeness, equivariance, invariance, and disentanglement probes.

**Questions to answer:**
1. What are the best available open-source implementations of the models in
   the paper (SS-VQ-VAE, TS-DSAE, AFTER)? Are checkpoints available?
2. What is the simplest, highest-quality pre-trained music audio model we can
   use as an embedding backbone today? Options:
   - CLAP / CLASP music-text models.
   - EnCodec / DAC neural codecs.
   - Jukebox VQ-VAE.
   - MusicLM / Stable Audio encoders.
   - A custom structure–timbre disentangled autoencoder.
3. How do we train an SAE on top of those embeddings to get sparse,
   interpretable features? Recommended libraries (PyTorch, sae-lens,
   open-source SAE trainers)?
4. What audio input should we use? (Spotify 30s previews, YouTube audio,
   uploaded files, full catalog via scraping?) What are the copyright and
   storage implications?
5. What compute budget is realistic? (GPU hours, dataset size, embedding
   dimension, training time for a few thousand tracks.)
6. How do we evaluate the SAE using the four axes from the paper
   (informativeness, equivariance, invariance, disentanglement)? What datasets
   (Slakh2100, SynTheory, MAESTRO, MusicNet) and probes are needed?
7. What is the fastest A&R-facing proof-of-concept? (E.g., “sounds like”
   similarity using cosine distance between embeddings, or a dashboard that
   plots tracks in a 2D UMAP of the SAE latent space.)
8. How should the module be integrated? As a separate Python service that
   writes `AudioEmbedding` rows back into the SQLite/Postgres DB, or as a
   serverless function?

**Success criteria:** A concrete implementation plan for a first experiment:
which model, which audio source, how many tracks, expected compute, and what
A&R output it produces.

---

## 6. Scoring and anomaly detection benchmarks

**Goal:** Validate that the scoring weights and anomaly thresholds in
`lib/scoring.ts` and `lib/anomaly.ts` actually predict artist breakouts.

**Questions to answer:**
1. Are there public datasets or case studies of artist breakout curves on
   Spotify/TikTok/Instagram? (Chartmetric case studies, TikTok breakout lists,
   Spotify “On the Rise” artists, industry reports.)
2. What statistical methods are standard for early breakout detection in
   time-series? (z-scores, changepoint detection, ARIMA/Prophet residuals,
   cohort percentiles, Bayesian switchpoint detection.)
3. What is a reasonable baseline to beat? (e.g., “flag any artist whose
   TikTok follower growth is >2 standard deviations above their 14-day
   median.”)
4. How should we evaluate the anomaly detector without ground truth? (Manual
   A&R labels on historical examples, retrospective precision on known
   breakouts, interleaving with random artists.)
5. What platform-specific thresholds work for small indie artists vs. major
   label artists? Should thresholds be per-artist (personal baseline) or
   cohort-based (percentile across all monitored artists)?

**Success criteria:** A recommended tuning protocol and a small set of
benchmark artists to test the detector against.

---

## 7. Cloud, auth, and job scheduling

**Goal:** Move from local SQLite to a team-usable, cloud-hosted setup.

**Questions to answer:**
1. For a small team (2–5 A&Rs, <10k artists), what is the cheapest reliable
   stack? (Supabase Postgres + Vercel, Railway, Fly.io, Render, self-hosted?)
2. How do we schedule the daily refresh job in the cloud? (Vercel Cron,
   GitHub Actions, Railway scheduler, a small Docker cron container, AWS
   EventBridge + Lambda.)
3. What auth options are simplest? (NextAuth.js, Clerk, Supabase Auth, custom
   JWT.)
4. What is the rough monthly cost for the stack at 500 artists / daily refresh
   plus the web app?
5. How do we migrate the SQLite `dev.db` to Postgres without losing data?

**Success criteria:** A recommended hosting architecture, migration plan, and
monthly cost estimate.

---

## Research priority order

1. **Spotify API unlock** — needed immediately to stop relying on manual data.
2. **TikTok/Instagram data source** — second biggest blocker for real scores.
3. **Contact discovery** — directly actionable for A&R outreach.
4. **Signed/unsigned evidence** — important, but lower urgency than contact discovery.
5. **Cloud + auth** — needed once the team wants to share the tool.
6. **Audio parser + SAE** — longer-term R&D; depends on audio source and compute budget.
7. **Scoring / anomaly benchmarks** — ongoing; best done after real data flows in.

---

## Deliverable checklist

For each of the seven areas above, the research report should contain:

- [ ] Bottom-line recommendation.
- [ ] Tools / APIs / libraries with links.
- [ ] Implementation sketch or code snippet.
- [ ] Cost estimate.
- [ ] ToS / legal / privacy risk summary.
- [ ] First validation experiment.
