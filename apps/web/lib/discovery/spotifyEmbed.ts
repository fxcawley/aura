import {
  extractSpotifyPlaylistId,
  parseSpotifyPlaylistEmbed,
  type SpotifyPlaylistSnapshot,
} from "@aura/core/parsers/spotifyEmbed";

export {
  extractSpotifyPlaylistId,
  parseSpotifyPlaylistEmbed,
  type SpotifyPlaylistSnapshot,
  type SpotifyPlaylistTrack,
} from "@aura/core/parsers/spotifyEmbed";

export async function collectSpotifyPlaylist(input: string): Promise<SpotifyPlaylistSnapshot> {
  const id = extractSpotifyPlaylistId(input);
  if (!id) throw new Error("Enter a valid Spotify playlist URL, URI, or ID.");
  const response = await fetch(`https://open.spotify.com/embed/playlist/${id}`, {
    headers: {
      "User-Agent": "AuRa/0.1 (+local A&R research tool)",
      Accept: "text/html",
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Spotify embed returned HTTP ${response.status}.`);
  return parseSpotifyPlaylistEmbed(await response.text());
}
