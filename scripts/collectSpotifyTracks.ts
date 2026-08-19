import { PrismaClient } from "@aura/db";
import { runSpotifyTrackCollection } from "../services/collector/src/runtime/trackRun";

const prisma = new PrismaClient();

async function main() {
  const trackIds = process.argv.slice(2).filter((argument) => argument !== "--");
  if (!trackIds.length) throw new Error("Usage: pnpm collect:spotify-tracks -- <track-id> [...track-id]");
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
