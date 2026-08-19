import { collectSpotifyPlaylist } from "../services/collector/src/spotify/playlist";

const DEFAULT_PLAYLISTS = [
  "https://open.spotify.com/playlist/37i9dQZF1DWSI21IGRaeuC",
  "https://open.spotify.com/playlist/37i9dQZF1DWSIO2QWRavWZ",
  "https://open.spotify.com/playlist/37i9dQZF1DWSluyUi4YGjq",
  "https://open.spotify.com/playlist/37i9dQZF1DWT0upuUFtT7o",
  "https://open.spotify.com/playlist/37i9dQZF1DWWjGdmeTyeJ6",
];

async function main() {
  try {
    (process as NodeJS.Process & { loadEnvFile?: (path?: string) => void }).loadEnvFile?.();
  } catch {}

  const playlists = process.argv.slice(2).filter((argument) => argument !== "--");
  const inputs = playlists.length ? playlists : DEFAULT_PLAYLISTS;
  for (const input of inputs) {
    const playlist = await collectSpotifyPlaylist(input);
    console.log(`${playlist.collector}\t${playlist.tracks.length}\t${playlist.name}\t${playlist.url}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
