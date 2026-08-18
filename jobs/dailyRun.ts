import { PrismaClient } from "@aura/db";
import { recalcAll } from "../apps/web/lib/engine";

const prisma = new PrismaClient();

async function main() {
  const results = await recalcAll();
  const [candidateCount, monitoredCount] = await Promise.all([
    prisma.artist.count({ where: { universeState: "CANDIDATE" } }),
    prisma.artist.count({ where: { universeState: "MONITORED" } }),
  ]);
  console.log(`Artists reviewed: ${results.length}`);
  console.log(`Candidates: ${candidateCount}`);
  console.log(`Monitored: ${monitoredCount}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
