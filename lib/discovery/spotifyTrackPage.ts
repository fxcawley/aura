export interface SpotifyTrackPageData {
  trackId: string;
  trackName: string;
  artistId: string | null;
  artistName: string | null;
  albumId: string | null;
  cumulativeStreams: bigint | null;
  copyright: string | null;
}

function initialState(html: string): Record<string, unknown> {
  const marker = '<script id="initialState" type="text/plain">';
  const start = html.indexOf(marker);
  if (start < 0) throw new Error("Spotify track page did not include initial state.");
  const contentStart = start + marker.length;
  const end = html.indexOf("</script>", contentStart);
  if (end < 0) throw new Error("Spotify track page initial state was incomplete.");
  return JSON.parse(Buffer.from(html.slice(contentStart, end), "base64").toString("utf8"));
}

function findPlaycount(value: unknown, trackId: string): bigint | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    (record.id === trackId || record.uri === `spotify:track:${trackId}`) &&
    typeof record.playcount === "string" &&
    /^\d+$/.test(record.playcount)
  ) {
    return BigInt(record.playcount);
  }
  for (const child of Object.values(record)) {
    const found = findPlaycount(child, trackId);
    if (found != null) return found;
  }
  return null;
}

export function parseSpotifyTrackPage(html: string, trackId: string): SpotifyTrackPageData {
  const state = initialState(html) as {
    entities?: { items?: Record<string, {
      id?: string;
      name?: string;
      firstArtist?: { items?: Array<{ id?: string; profile?: { name?: string } }> };
      albumOfTrack?: {
        id?: string;
        copyright?: { items?: Array<{ text?: string }> };
      };
    }> };
  };
  const entity = state.entities?.items?.[`spotify:track:${trackId}`];
  if (!entity) throw new Error("Spotify initial state did not contain the requested track.");
  const artist = entity.firstArtist?.items?.[0];
  return {
    trackId,
    trackName: entity.name ?? "Unknown track",
    artistId: artist?.id ?? null,
    artistName: artist?.profile?.name ?? null,
    albumId: entity.albumOfTrack?.id ?? null,
    cumulativeStreams: findPlaycount(state, trackId),
    copyright: entity.albumOfTrack?.copyright?.items?.map((item) => item.text).filter(Boolean).join(" ") || null,
  };
}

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
