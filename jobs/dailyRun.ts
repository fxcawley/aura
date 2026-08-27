import { PrismaClient } from "@aura/db";
import { recalcAll } from "../apps/web/lib/engine";
import { persistSpotifyDailyMetrics } from "../services/collector/src/runtime/rollupJob";
import { persistSpotifyMomentumScores } from "../services/collector/src/runtime/scoreJob";
import {
  collectableSpotifyTrackIds,
  runSpotifyTrackCollection,
} from "../services/collector/src/runtime/trackRun";

const prisma = new PrismaClient();

async function main() {
  const trackIds = await collectableSpotifyTrackIds(prisma);
  const collection = await runSpotifyTrackCollection({ db: prisma, trackIds });
  const rollup = await persistSpotifyDailyMetrics(prisma);
  const scoring = await persistSpotifyMomentumScores(prisma);
  const results = await recalcAll();
  const [candidateCount, monitoredCount] = await Promise.all([
    prisma.artist.count({ where: { universeState: "CANDIDATE" } }),
    prisma.artist.count({ where: { universeState: "MONITORED" } }),
  ]);
  console.log(`Spotify tracks collected: ${collection.completed}; failed: ${collection.failed}`);
  console.log(`Daily metrics written: ${rollup.rows}; counter regressions: ${rollup.anomalies}`);
  console.log(`Artists scored: ${scoring.scored}`);
  console.log(`Artists reviewed: ${results.length}`);
  console.log(`Candidates: ${candidateCount}`);
  console.log(`Monitored: ${monitoredCount}`);
  if (collection.failed) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
