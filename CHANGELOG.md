# Changelog

This file records what changed and when, in plain language. Newest entries go at
the top. If you are not a coder: think of this as the tool's "release notes" — a
running history so anyone (including your Codex agent) can catch up quickly.

How to read a version number like `0.2.0`:
- The **middle** number (`2`) goes up when we add a new feature.
- The **last** number (`0`) goes up when we only fix small things.
- The **first** number (`0`) stays `0` until the tool is considered "finished
  enough" for a real 1.0 launch.

---

## [0.3.0] - 2026-08-12 — Architecture reset, and a broken build fixed

### Fixed
- **The repo did not build.** A merge conflict had been committed into
  `prisma/schema.prisma` (duplicate `createdAt`/`updatedAt` fields plus literal
  `<<<<<<<` markers), so `prisma validate` failed with 7 errors and
  `prisma generate` failed on every clean clone. Resolved to the union of both
  branches. `AGENTS.md` documents how to catch this class of bug.

### Added
- **`PLAN.md`** — the authoritative build plan for the encrypted beta: decision
  log, data model, 12-week milestones with binding exit gates, verification tasks,
  and a legal/risk register. This is now the single source of truth for what to
  build. All other roadmaps and TODO lists were removed.

### Changed
- `ARCHITECTURE.md` rewritten to describe the target system and to mark explicitly
  what is **not built yet** — including a current-vs-target table.
- `README.md` cut down to setup, commands, and an honest current-state section.
  Its TODO checklists were deleted in favour of `PLAN.md`.
- Research CSVs moved from `reports/` to `archive/research-2026-08/` to signal that
  they are one-shot artifacts, not live data. Script output paths updated.

### Removed
- `RESEARCH_BRIEF.md` and `AURA DOCS INIT.txt` — superseded by `PLAN.md`; their
  open questions and product theses were folded into it. Recover via
  `git show 62c714f:<file>` if needed.

### Findings from auditing the Spotify work (details in `PLAN.md`)
- Playlist → deduplicated artist collection **works** (627 playlists, ~6,800
  artists), but the embed page returns a truncated tracklist (~82 tracks) and
  artists are keyed by display name with no Spotify IDs.
- Copyright (`©`/`℗`) extraction **works** and is ~99.99% reliable.
- Signed/unsigned classification is **weaker than believed**: 62% of artists land
  in `REVIEW`, and 932 of 954 "unsigned" verdicts come from a single rule ("artist
  name appears in the copyright line") that passes management companies through.
  The rules themselves live in an unversioned Google Doc.
- **There is no daily stream count.** Spotify exposes a lifetime cumulative
  `playcount`; velocity must be derived by differencing our own daily snapshots.
  No code did that, the cache never expired, and `observed_at` was stamped at write
  time rather than fetch time — so the existing CSVs cannot support day-over-day
  math. `DiscoveryTrackSnapshot` had zero writers.

---

## [0.2.0] - 2026-07-05 — Real Spotify data

### Added
- **Live Spotify connection.** The tool can now pull *real* numbers from Spotify
  instead of made-up sample data: an artist's follower count, popularity score
  (0–100), genres, and their current top tracks.
- **"Refresh from Spotify" button** on each artist's profile page. Click it and
  the tool goes to Spotify, grabs the latest numbers, and updates that artist.
- **Automatic refresh** during the daily job (`npm run daily`) for every artist
  that has a Spotify link saved.
- **Auto-fill on add.** If you paste a Spotify link when adding a new artist, the
  tool immediately pulls their Spotify data.
- **`npm run test:spotify`** — a quick check to confirm your Spotify keys work.
- `.env.example` file showing which secret keys the tool needs.

### Notes / limitations (important)
- Spotify's official connection does **not** share **monthly listeners** or
  **exact stream counts**. Those still have to be typed in by hand. Everything
  else on Spotify is now automatic.
- TikTok and Instagram are **not** connected yet. That is intentional — real
  TikTok/IG data will come from a **separate tool** later (see TODOs). For now,
  enter those numbers manually.

### Setup you need to do once
- Make a free Spotify developer app, then paste its two keys into the `.env` file
  (`SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`). Full steps are in `README.md`.

---

## [0.1.1] - 2026-07-05 — Bug fix: buttons weren't working

### Fixed
- Buttons like **Recalculate** were failing with an "Application error" message.
  Cause: the app blocks button actions when the web address doesn't match what
  it expects. Fixed the settings so buttons work when you open the app directly
  at **http://localhost:3001**.
- **Tip:** open the app in your normal web browser at `http://localhost:3001`,
  not inside the code editor's little preview window. Buttons only work reliably
  in a real browser tab.

---

## [0.1.0] - 2026-07-05 — First working version (MVP)

### Added
- The whole starter app: a dashboard, an artist database, an "add artist" form,
  and a detailed profile page for each artist.
- **Priority Chart** — artists sorted by score, highest first. Only artists
  scoring 60 or above show here; everyone else is still saved in the database.
- **Manual data entry** — type in each artist's daily Spotify / TikTok / Instagram
  numbers on their profile.
- **Automatic scoring** — a transparent, rules-based score (no AI yet) that you
  can read and adjust. It combines Spotify, TikTok, Instagram, and "signals"
  (like playlist adds) into one 0–100 priority score.
- **Alerts** — the tool flags things worth your attention: a track suddenly
  performing, a big score jump, an artist crossing the priority line for the
  first time, or an artist going quiet for too long.
- **Daily Review page** — shows who still needs today's numbers entered.
- **Sample data** — three example artists with a week of history so the charts
  aren't empty on day one.
- **Daily job** (`npm run daily`) — recalculates all scores and generates alerts.
- **Backups** (`npm run backup`) and **CSV import** (`npm run import:csv`).

### Known limitations
- No real scraping yet (that arrived in 0.2.0 for Spotify).
- Runs only on your own computer. No login, no cloud, single user.
