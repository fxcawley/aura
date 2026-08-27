import { IdentityMethod, Platform, PrismaClient, UniverseState } from "@aura/db";

const prisma = new PrismaClient();

const seeds = [
  { displayName: "Nova Vale", countryCode: "US", primaryGenre: "Alt-pop", externalId: "seed-nova-vale" },
  { displayName: "The Paper Kites Jr", countryCode: "US", primaryGenre: "Indie folk", externalId: "seed-paper-kites" },
  { displayName: "KAIRO", countryCode: "GB", primaryGenre: "Hyperpop", externalId: "seed-kairo" },
];

function normalizeName(displayName: string): string {
  return displayName.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

async function main() {
  for (const seed of seeds) {
    const identity = await prisma.artistIdentity.findUnique({
      where: { platform_externalId: { platform: Platform.SPOTIFY, externalId: seed.externalId } },
      include: { artist: true },
    });
    if (!identity) {
      await prisma.artist.create({
        data: {
          displayName: seed.displayName,
          normalizedName: normalizeName(seed.displayName),
          countryCode: seed.countryCode,
          primaryGenre: seed.primaryGenre,
          universeState: UniverseState.MONITORED,
          identities: { create: { platform: Platform.SPOTIFY, externalId: seed.externalId, method: IdentityMethod.MANUAL } },
        },
      });
    }
  }
  console.log(`Seeded ${seeds.length} artists.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
