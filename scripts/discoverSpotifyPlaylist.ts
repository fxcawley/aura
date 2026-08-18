import { prisma } from "../apps/web/lib/prisma";
import { ingestSpotifyPlaylist } from "../apps/web/lib/discovery/ingestSpotifyPlaylist";

async function main() {
  const input = process.argv[2];
  if (!input) {
    throw new Error("Usage: npm run discover:spotify -- <Spotify playlist URL>");
  }
  const result = await ingestSpotifyPlaylist(input);
  console.log(`\n${result.playlist}`);
  console.log(`${result.tracksSeen} tracks checked, ${result.candidatesNew} new candidate appearances.`);
  console.log(`${result.artistNames.length} artists found:\n`);
  result.artistNames.forEach((name) => console.log(`- ${name}`));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
