import assert from "node:assert/strict";
import test from "node:test";
import { detectBreakout } from "@aura/core/anomaly";

const day = (offset: number) => new Date(Date.UTC(2026, 0, 1 + offset));

test("scores a sharp total-score acceleration from plain input rows", () => {
  const result = detectBreakout({
    scores: [
      { scoreDate: day(0), totalScore: 40 },
      { scoreDate: day(1), totalScore: 42 },
      { scoreDate: day(2), totalScore: 41 },
      { scoreDate: day(3), totalScore: 55 },
    ],
    metrics: [],
    tracks: [],
  });

  assert.equal(result.score, 30);
  assert.equal(result.isAnomaly, false);
  assert.match(result.reasons[0], /total score 55/);
});

test("combines metric and track spikes without a database dependency", () => {
  const result = detectBreakout({
    scores: [],
    metrics: [
      { platform: "SPOTIFY", snapshotDate: day(0), followers: 100, monthlyListeners: null, totalLikes: null, avgRecentPostViews: null, ugcCreates: null, catalogStreams: null },
      { platform: "SPOTIFY", snapshotDate: day(1), followers: 110, monthlyListeners: null, totalLikes: null, avgRecentPostViews: null, ugcCreates: null, catalogStreams: null },
      { platform: "SPOTIFY", snapshotDate: day(2), followers: 120, monthlyListeners: null, totalLikes: null, avgRecentPostViews: null, ugcCreates: null, catalogStreams: null },
      { platform: "SPOTIFY", snapshotDate: day(3), followers: 800, monthlyListeners: null, totalLikes: null, avgRecentPostViews: null, ugcCreates: null, catalogStreams: null },
    ],
    tracks: [
      {
        name: "Breakout Single",
        snapshots: [
          { snapshotDate: day(0), streams: 1000 },
          { snapshotDate: day(1), streams: 1000 },
          { snapshotDate: day(2), streams: 1000 },
          { snapshotDate: day(3), streams: 12000 },
        ],
      },
    ],
  });

  assert.equal(result.score, 55);
  assert.equal(result.isAnomaly, false);
  assert.equal(result.reasons.length, 2);
});
