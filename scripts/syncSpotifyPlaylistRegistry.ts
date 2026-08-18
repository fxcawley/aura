import { syncSpotifyPlaylistRegistry } from "../apps/web/lib/discovery/spotifyPlaylistRegistry";

const DEFAULT_PLAYLIST_DOC =
  "https://docs.google.com/document/d/1EnzaxywZfcK8-uvaUhpg5uyWwEtvSnTK_PdALdOB5ic/edit";

async function main() {
  const result = await syncSpotifyPlaylistRegistry(process.argv[2] ?? DEFAULT_PLAYLIST_DOC);
  console.log(`Playlist registry: ${result.found} found, ${result.created} created, ${result.updated} updated.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
