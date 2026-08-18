import { collectSpotifyPlaylist } from "./spotifyEmbed";

export interface SpotifyDiscoveryResult {
  sourceId: string;
  playlist: string;
  tracksSeen: number;
  candidatesNew: number;
  artistNames: string[];
}

export async function ingestSpotifyPlaylist(url: string): Promise<SpotifyDiscoveryResult> {
  const snapshot = await collectSpotifyPlaylist(url);
  const artistNames = [...new Set(snapshot.tracks.flatMap((track) => track.artistNames))].sort((a, b) => a.localeCompare(b));
  return {
    sourceId: "",
    playlist: snapshot.name,
    tracksSeen: snapshot.tracks.length,
    candidatesNew: 0,
    artistNames,
  };
}
