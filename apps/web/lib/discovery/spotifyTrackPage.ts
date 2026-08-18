import { parseSpotifyTrackPage, type SpotifyTrackPageData } from "@aura/core/parsers/spotifyTrackPage";

export { parseSpotifyTrackPage, type SpotifyTrackPageData } from "@aura/core/parsers/spotifyTrackPage";

export async function collectSpotifyTrackPage(trackId: string): Promise<SpotifyTrackPageData> {
  if (!/^[A-Za-z0-9]+$/.test(trackId)) throw new Error("Invalid Spotify track ID.");
  const response = await fetch(`https://open.spotify.com/track/${trackId}`, {
    headers: {
      "User-Agent": "AuRa/0.1 (+local A&R research tool)",
      Accept: "text/html",
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Spotify track page returned HTTP ${response.status}.`);
  return parseSpotifyTrackPage(await response.text(), trackId);
}
