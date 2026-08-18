const PLAYLIST_ID = /(?:spotify:playlist:|open\.spotify\.com\/(?:embed\/)?playlist\/)([A-Za-z0-9]+)/;

export interface SpotifyPlaylistTrack {
  id: string;
  name: string;
  artistNames: string[];
  url: string;
}

export interface SpotifyPlaylistSnapshot {
  id: string;
  name: string;
  owner: string;
  url: string;
  tracks: SpotifyPlaylistTrack[];
}

export function extractSpotifyPlaylistId(input: string): string | null {
  return input.trim().match(PLAYLIST_ID)?.[1] ?? null;
}

function nextData(html: string): unknown {
  const marker = '<script id="__NEXT_DATA__" type="application/json">';
  const start = html.indexOf(marker);
  if (start < 0) throw new Error("Spotify embed did not include its playlist data.");
  const contentStart = start + marker.length;
  const end = html.indexOf("</script>", contentStart);
  if (end < 0) throw new Error("Spotify embed playlist data was incomplete.");
  return JSON.parse(html.slice(contentStart, end));
}

export function parseSpotifyPlaylistEmbed(html: string): SpotifyPlaylistSnapshot {
  const data = nextData(html) as {
    props?: {
      pageProps?: {
        state?: {
          data?: {
            entity?: {
              id?: string;
              name?: string;
              subtitle?: string;
              trackList?: Array<{ uri?: string; title?: string; subtitle?: string }>;
            };
          };
        };
      };
    };
  };
  const entity = data.props?.pageProps?.state?.data?.entity;
  if (!entity?.id || !entity.name || !Array.isArray(entity.trackList)) {
    throw new Error("Spotify embed payload did not contain a playlist.");
  }

  const tracks = entity.trackList.flatMap((track) => {
    const id = track.uri?.match(/^spotify:track:([A-Za-z0-9]+)$/)?.[1];
    if (!id || !track.title || !track.subtitle) return [];
    const artistNames = track.subtitle
      .split(/,\s*|\u00a0/)
      .map((name) => name.trim())
      .filter(Boolean);
    return [{
      id,
      name: track.title,
      artistNames,
      url: `https://open.spotify.com/track/${id}`,
    }];
  });

  return {
    id: entity.id,
    name: entity.name,
    owner: entity.subtitle ?? "Spotify",
    url: `https://open.spotify.com/playlist/${entity.id}`,
    tracks,
  };
}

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
