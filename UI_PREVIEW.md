# Priority chart UI preview

The home page is a self-contained design prototype. It uses 12 fictional artists from `lib/priority-demo.ts`; it does not read or update the artist database or calculate production scores.

## Run locally

Use Node 22 or newer, then:

```bash
npm run dev -- --hostname 127.0.0.1 --port 3000
```

On this Mac, the bundled current Node can also launch the installed Next.js directly:

```bash
/Users/jared/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3000
```

Open http://127.0.0.1:3000.

## Interactions

- Product branding always uses **AuRa**, including logos and score labels.
- The only workspace views are **Priority chart** and **My List**. On narrow screens they remain visible in a top view switcher.
- Artists are sorted by descending AuRa score with no numbered artist column.
- Seven columns: artist; AuRa score; AuRa score history; 7-day TikTok follower/like velocity; 7-day Spotify top-10 catalog velocity; 7-day Instagram follower velocity; Reach out.
- Velocity is the last seven days' daily average. Percentage change compares this with the previous seven days' daily average. This is a prototype definition for product review, not the production scoring algorithm.
- Score history uses 30 daily values on a fixed 0–100 scale. The score change compares with seven days ago.
- The Spotify catalog is computed from the same ten tracks shown in the expanded Tracks view. Each period uses this same track cohort.
- Click a row to expand its dashboard inline. Multiple dashboards can remain open; Collapse all restores the scan view.
- Genre filters apply to scored artists. There are no monthly-listener, signing-status, tag, time-in-chart, home, or search controls.
- Notes and My List retain the existing browser storage key `aura-priority-demo-v1`; they are not shared with teammates or persisted to the backend.
- My List accepts a TikTok, Spotify, or Instagram post, song, or artist-profile URL. Manually added links remain pending until the data pipeline identifies and scores the artist.
- Reach out opens an inline editable introduction. Copy message copies only the message to the clipboard. No email or external message is sent; no contacts are fabricated. Outreach edits last for the current page session.
- Narrow screens stack the seven fields in the same order, without hiding velocity data.

## Engineering handoff

`app/page.tsx` renders `components/priority/PriorityChart.tsx`. Visual styles are scoped to `priority.module.css`. `components/AppShell.tsx` preserves the existing navigation/layout on other routes. No dependency additions are required.

The demo fixtures and calculations live in `lib/priority-demo.ts` and `lib/priority-metrics.ts`. When the pipeline is ready, replace them with actual period snapshots and score history. Verify signing eligibility before including an artist in the UI. Keep missing metrics distinct from zero and agree on the velocity definition and score scale with the pipeline team. Replace local notes and My List storage with authenticated persistence before team use.

The pre-existing unresolved merge in `prisma/schema.prisma` and generated Prisma client mismatch block a clean repository-wide type check. The UI can be served independently without resolving that backend work.
