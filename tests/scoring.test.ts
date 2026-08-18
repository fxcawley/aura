import assert from "node:assert/strict";
import test from "node:test";
import { computeScore, scoreSpotify, scoreTiktok } from "@aura/core/scoring";

test("marks a score provisional when platforms are missing", () => {
  const result = computeScore({
    today: { spotify: { followers: 1100 } },
    prev: { spotify: { followers: 1000 } },
  });

  assert.equal(result.dataCompleteness, 33);
  assert.equal(result.isProvisional, true);
  assert.equal(result.scoreVersion, "v2");
});

test("marks a score complete when all platform snapshots exist", () => {
  const result = computeScore({
    today: { spotify: {}, tiktok: {}, instagram: {} },
    prev: {},
  });

  assert.equal(result.dataCompleteness, 100);
  assert.equal(result.isProvisional, false);
});

test("applies Spotify threshold boundaries exactly", () => {
  const result = scoreSpotify(
    { catalogStreams: 50_000, followers: 1_100 },
    { catalogStreams: 45_000, followers: 1_000 },
    { streams24h: 15_000, pctGrowth: 10, absGrowth: 10_000 }
  );

  assert.equal(result.score, 90);
});

test("does not award TikTok threshold points below the boundary", () => {
  const result = scoreTiktok(
    {
      followers: 1_099,
      totalLikes: 14_999,
      avgRecentPostViews: 49_999,
      avgRecentPostLikes: 4_999,
      ugcCreates: 39,
    },
    { followers: 1_000, totalLikes: 10_000 }
  );

  assert.equal(result.score, 0);
});

test("caps weighted signal score at 100", () => {
  const result = computeScore({
    today: {},
    prev: {},
    signalScore: 180,
  });

  assert.equal(result.signalScore, 100);
});
