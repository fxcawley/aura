import { IdentityMethod, Platform, PrismaClient, UniverseState } from "@aura/db";
import { startOfUtcDay } from "@aura/core/date";

const prisma = new PrismaClient();

const seeds = [
  { displayName: "Nova Vale", countryCode: "US", primaryGenre: "Alt-pop", externalId: "seed-nova-vale", total: 82, cohortPct: 0.98 },
  { displayName: "The Paper Kites Jr", countryCode: "US", primaryGenre: "Indie folk", externalId: "seed-paper-kites", total: 63, cohortPct: 0.81 },
  { displayName: "KAIRO", countryCode: "GB", primaryGenre: "Hyperpop", externalId: "seed-kairo", total: 71, cohortPct: 0.9 },
];

function normalizeName(displayName: string): string {
  return displayName.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

async function main() {
  const scoreDate = startOfUtcDay();
  for (const seed of seeds) {
    const identity = await prisma.artistIdentity.findUnique({
      where: { platform_externalId: { platform: Platform.SPOTIFY, externalId: seed.externalId } },
      include: { artist: true },
    });
    const artist = identity?.artist ?? await prisma.artist.create({
      data: {
        displayName: seed.displayName,
        normalizedName: normalizeName(seed.displayName),
        countryCode: seed.countryCode,
        primaryGenre: seed.primaryGenre,
        universeState: UniverseState.MONITORED,
        identities: { create: { platform: Platform.SPOTIFY, externalId: seed.externalId, method: IdentityMethod.MANUAL } },
      },
    });
    await prisma.candidateScore.upsert({
      where: { artistId_scoreDate: { artistId: artist.id, scoreDate } },
      create: {
        artistId: artist.id,
        scoreDate,
        scoreVersion: "seed-v1",
        total: seed.total,
        components: {},
        gates: {},
        cohortId: "seed",
        cohortPct: seed.cohortPct,
        explanation: ["Seeded demo score"],
      },
      update: { total: seed.total, cohortPct: seed.cohortPct },
    });
  }
  console.log(`Seeded ${seeds.length} artists.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
