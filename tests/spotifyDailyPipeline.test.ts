import assert from "node:assert/strict";
import test from "node:test";
import {
  CollectorRunStatus,
  IdentityMethod,
  MetricValueKind,
  ObservationSubjectType,
  Platform,
  PrismaClient,
} from "@aura/db";
import { persistSpotifyDailyMetrics } from "../services/collector/src/runtime/rollupJob";
import {
  persistSpotifyMomentumScores,
  SPOTIFY_MOMENTUM_SCORE_VERSION,
} from "../services/collector/src/runtime/scoreJob";

const prisma = new PrismaClient();

test("persists a Spotify observation-to-score pipeline", async () => {
  const rollback = new Error("rollback test transaction");
  await assert.rejects(
    prisma.$transaction(async (tx) => {
      const suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
      const externalArtistId = `pipeline-artist-${suffix}`;
      const externalTrackId = `pipeline-track-${suffix}`;
      const artist = await tx.artist.create({
        data: {
          displayName: "Pipeline Artist",
          normalizedName: "pipeline artist",
          identities: {
            create: {
              platform: Platform.SPOTIFY,
              externalId: externalArtistId,
              method: IdentityMethod.EXACT_ID,
            },
          },
        },
      });
      const track = await tx.track.create({
        data: {
          platform: Platform.SPOTIFY,
          externalId: externalTrackId,
          title: "Pipeline Track",
          artists: { create: { artistId: artist.id, isPrimary: true } },
        },
      });
      const firstRun = await tx.collectorRun.create({
        data: { collector: "test.spotify.trackPage", status: CollectorRunStatus.OK },
      });
      const secondRun = await tx.collectorRun.create({
        data: { collector: "test.spotify.trackPage", status: CollectorRunStatus.OK },
      });
      await tx.observation.createMany({
        data: [
          {
            subjectType: ObservationSubjectType.TRACK,
            subjectId: externalTrackId,
            trackId: track.id,
            platform: Platform.SPOTIFY,
            metric: "spotify.track.playcount",
            valueNum: 100n,
            valueKind: MetricValueKind.COUNTER,
            observedAt: new Date("2099-01-01T12:00:00.000Z"),
            runId: firstRun.id,
          },
          {
            subjectType: ObservationSubjectType.TRACK,
            subjectId: externalTrackId,
            trackId: track.id,
            platform: Platform.SPOTIFY,
            metric: "spotify.track.playcount",
            valueNum: 150n,
            valueKind: MetricValueKind.COUNTER,
            observedAt: new Date("2099-01-02T12:00:00.000Z"),
            runId: secondRun.id,
          },
        ],
      });

      const rollup = await persistSpotifyDailyMetrics(tx);
      const scoring = await persistSpotifyMomentumScores(tx, new Date("2099-01-02T00:00:00.000Z"));
      const daily = await tx.metricDaily.findUniqueOrThrow({
        where: {
          subjectType_subjectId_metric_day: {
            subjectType: ObservationSubjectType.TRACK,
            subjectId: externalTrackId,
            metric: "spotify.track.playcount",
            day: new Date("2099-01-02T00:00:00.000Z"),
          },
        },
      });
      const score = await tx.candidateScore.findUniqueOrThrow({
        where: {
          artistId_scoreDate_scoreVersion: {
            artistId: artist.id,
            scoreDate: new Date("2099-01-02T00:00:00.000Z"),
            scoreVersion: SPOTIFY_MOMENTUM_SCORE_VERSION,
          },
        },
      });

      assert.ok(rollup.rows >= 2);
      assert.equal(rollup.anomalies, 0);
      assert.equal(scoring.scored, 1);
      assert.equal(daily.delta1d, 50n);
      assert.equal(daily.velocity, 50);
      assert.equal(daily.trackId, track.id);
      assert.equal(score.total, 100);
      assert.equal(score.cohortPct, 1);
      assert.deepEqual(score.explanation, [
        "50 estimated daily Spotify streams across 1 primary track.",
        "100th percentile among artists with enough data today.",
      ]);
      throw rollback;
    }),
    rollback
  );
});

test.after(async () => {
  await prisma.$disconnect();
});
