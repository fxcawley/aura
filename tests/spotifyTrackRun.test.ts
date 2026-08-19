import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CollectorRunStatus, PrismaClient } from "@aura/db";
import { runSpotifyTrackCollection } from "../services/collector/src/runtime/trackRun";

const prisma = new PrismaClient();
const trackId = "0kosUz0jePvjiz4ctmR6wL";
const fixture = readFileSync(`packages/core/test/fixtures/spotify-track-${trackId}.html`, "utf8");

function unavailableFixture(id: string): string {
  const state = {
    entities: {
      items: {
        [`spotify:track:${id}`]: {
          name: "Unavailable track",
          firstArtist: { items: [{ id: "runtimeartist", profile: { name: "Runtime Artist" } }] },
        },
      },
    },
  };
  return `<script id="initialState" type="text/plain">${Buffer.from(JSON.stringify(state)).toString("base64")}</script>`;
}

test("finalizes one CollectorRun for each unique track", async () => {
  const unavailableTrackId = "1234567890123456789012";
  const rollback = new Error("rollback test transaction");
  await assert.rejects(
    prisma.$transaction(async (tx) => {
      const summary = await runSpotifyTrackCollection({
        db: tx,
        trackIds: [trackId, trackId, unavailableTrackId],
        fetchTrackPage: async (id) => ({
          html: id === trackId ? fixture : unavailableFixture(id),
          observedAt: new Date(id === trackId ? "2026-01-02T01:00:00.000Z" : "2026-01-02T01:05:00.000Z"),
        }),
      });
      const runIds = summary.results.map((result) => result.runId);
      const runs = await tx.collectorRun.findMany({
        where: { id: { in: runIds } },
        orderBy: { startedAt: "asc" },
      });
      const observations = await tx.observation.findMany({ where: { runId: { in: runIds } } });

      assert.equal(summary.completed, 2);
      assert.equal(summary.failed, 0);
      assert.equal(runs.length, 2);
      assert.ok(runs.every((run) => run.status === CollectorRunStatus.OK));
      assert.ok(runs.every((run) => run.itemsOk === 1 && run.itemsFail === 0));
      assert.equal(observations.length, 2);
      throw rollback;
    }),
    rollback
  );
});

test.after(async () => {
  await prisma.$disconnect();
});
