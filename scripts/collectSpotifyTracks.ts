import { PrismaClient } from "@aura/db";
import {
  collectableSpotifyTrackIds,
  runSpotifyTrackCollection,
} from "../services/collector/src/runtime/trackRun";

const prisma = new PrismaClient();

async function main() {
  const requestedTrackIds = process.argv.slice(2).filter((argument) => argument !== "--");
  const trackIds = requestedTrackIds.length ? requestedTrackIds : await collectableSpotifyTrackIds(prisma);
  if (!trackIds.length) throw new Error("No persisted Spotify tracks are eligible for collection.");
  const summary = await runSpotifyTrackCollection({ db: prisma, trackIds });
  console.log(`Completed: ${summary.completed}; failed: ${summary.failed}.`);
  for (const result of summary.results) {
    console.log(`${result.status}\t${result.trackId}\t${result.metric ?? result.error ?? ""}`);
  }
  if (summary.failed) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
