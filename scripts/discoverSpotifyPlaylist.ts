import { prisma } from "../apps/web/lib/prisma";
import { collectAndRecordSpotifyPlaylist } from "../services/collector/src/spotify/playlist";

async function main() {
  const input = process.argv[2];
  if (!input) {
    throw new Error("Usage: pnpm discover:spotify -- <Spotify playlist URL>");
  }
  const playlist = await collectAndRecordSpotifyPlaylist(prisma, input);
  const artistNames = [...new Set(playlist.tracks.flatMap((track) => track.artists.map((artist) => artist.name)))].sort((a, b) => a.localeCompare(b));
  const persistedTracks = playlist.tracks.filter((track) => track.artists.length).length;
  console.log(`\n${playlist.name}`);
  console.log(`${persistedTracks} of ${playlist.tracks.length} tracks stored for daily collection.`);
  console.log(`${artistNames.length} artists linked:\n`);
  artistNames.forEach((name) => console.log(`- ${name}`));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
