import assert from "node:assert/strict";
import test from "node:test";
import { IdentityMethod, Platform, PrismaClient } from "@aura/db";
import { persistSpotifyArtistIdentities } from "@aura/db/artistIdentity";

const prisma = new PrismaClient();

test("persists every credited Spotify artist by exact external ID", async () => {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  const primaryId = `primary${suffix}`;
  const featuredId = `featured${suffix}`;
  const rollback = new Error("rollback test transaction");

  await assert.rejects(
    prisma.$transaction(async (tx) => {
      const created = await persistSpotifyArtistIdentities(tx, [
        { id: primaryId, name: "Primary Artist", isPrimary: true },
        { id: featuredId, name: "Featured Artist", isPrimary: false },
      ]);
      const reused = await persistSpotifyArtistIdentities(tx, [
        { id: primaryId, name: "Different Display Name", isPrimary: true },
      ]);
      const identities = await tx.artistIdentity.findMany({
        where: { platform: Platform.SPOTIFY, externalId: { in: [primaryId, featuredId] } },
        orderBy: { externalId: "asc" },
      });

      assert.equal(created.length, 2);
      assert.ok(created.every((identity) => identity.created));
      assert.equal(reused[0].created, false);
      assert.equal(identities.length, 2);
      assert.ok(identities.every((identity) => identity.method === IdentityMethod.EXACT_ID));
      assert.ok(identities.every((identity) => identity.confidence === 1));
      throw rollback;
    }),
    rollback
  );
});

test.after(async () => {
  await prisma.$disconnect();
});
