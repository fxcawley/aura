import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  CollectorRunStatus,
  IdentityMethod,
  MetricValueKind,
  ObservationSubjectType,
  Platform,
  PrismaClient,
} from "@aura/db";
import { collectSpotifyTrackPageObservation } from "../services/collector/src/spotify/trackPage";

const prisma = new PrismaClient();
const trackId = "0kosUz0jePvjiz4ctmR6wL";
const fixture = readFileSync(`packages/core/test/fixtures/spotify-track-${trackId}.html`, "utf8");

function unavailableFixture(id: string): string {
  const state = {
    entities: {
      items: {
        [`spotify:track:${id}`]: {
          name: "Unavailable track",
          firstArtist: { items: [{ id: "artist123", profile: { name: "Artist" } }] },
        },
      },
    },
  };
  return `<script id="initialState" type="text/plain">${Buffer.from(JSON.stringify(state)).toString("base64")}</script>`;
}

test("writes fresh playcount observations and explicit unavailable coverage", async () => {
  const rollback = new Error("rollback test transaction");
  await assert.rejects(
    prisma.$transaction(async (tx) => {
      const firstRun = await tx.collectorRun.create({ data: { collector: "spotify.trackPage", status: CollectorRunStatus.RUNNING } });
      const secondRun = await tx.collectorRun.create({ data: { collector: "spotify.trackPage", status: CollectorRunStatus.RUNNING } });
      const unavailableRun = await tx.collectorRun.create({ data: { collector: "spotify.trackPage", status: CollectorRunStatus.RUNNING } });
      const firstObservedAt = new Date("2026-01-01T01:00:00.000Z");
      const secondObservedAt = new Date("2026-01-01T01:05:00.000Z");
      const unavailableObservedAt = new Date("2026-01-01T01:10:00.000Z");

      const first = await collectSpotifyTrackPageObservation({
        db: tx,
        runId: firstRun.id,
        trackId,
        fetchTrackPage: async () => ({ html: fixture, observedAt: firstObservedAt }),
      });
      const second = await collectSpotifyTrackPageObservation({
        db: tx,
        runId: secondRun.id,
        trackId,
        fetchTrackPage: async () => ({ html: fixture, observedAt: secondObservedAt }),
      });
      const unavailable = await collectSpotifyTrackPageObservation({
        db: tx,
        runId: unavailableRun.id,
        trackId: "1234567890123456789012",
        fetchTrackPage: async () => ({ html: unavailableFixture("1234567890123456789012"), observedAt: unavailableObservedAt }),
      });
      const observations = await tx.observation.findMany({
        where: { runId: { in: [firstRun.id, secondRun.id, unavailableRun.id] } },
        orderBy: { observedAt: "asc" },
      });
      const identities = await tx.artistIdentity.findMany({
        where: { platform: Platform.SPOTIFY, externalId: { in: ["0EmeFodog0BfCgMzAIvKQp", "3wcj11K77LjEY1PkEazffa", "artist123"] } },
      });
      const persistedTrack = await tx.track.findUniqueOrThrow({
        where: { platform_externalId: { platform: Platform.SPOTIFY, externalId: trackId } },
        include: { artists: true },
      });

      assert.equal(first.metric, "spotify.track.playcount");
      assert.equal(second.metric, "spotify.track.playcount");
      assert.equal(unavailable.metric, "spotify.track.playcount.unavailable");
      assert.equal(observations.length, 3);
      assert.deepEqual(observations.slice(0, 2).map((observation) => observation.observedAt), [firstObservedAt, secondObservedAt]);
      assert.ok(observations.slice(0, 2).every((observation) => observation.subjectType === ObservationSubjectType.TRACK));
      assert.ok(observations.slice(0, 2).every((observation) => observation.platform === Platform.SPOTIFY));
      assert.ok(observations.slice(0, 2).every((observation) => observation.valueKind === MetricValueKind.COUNTER));
      assert.equal(observations[0].valueNum, 355703367n);
      assert.equal(observations[2].metric, "spotify.track.playcount.unavailable");
      assert.equal(observations[2].valueFloat, 1);
      assert.equal(observations[2].valueKind, MetricValueKind.GAUGE);
      assert.ok(observations.every((observation) => observation.trackId != null));
      assert.equal(persistedTrack.title, "Dai Dai");
      assert.equal(persistedTrack.artists.length, 2);
      assert.equal(persistedTrack.artists.filter((artist) => artist.isPrimary).length, 1);
      assert.equal(identities.length, 3);
      assert.ok(identities.every((identity) => identity.method === IdentityMethod.EXACT_ID));
      throw rollback;
    }),
    rollback
  );
});

test.after(async () => {
  await prisma.$disconnect();
});
