import { ShapeChangedError } from "./errors";

export const SPOTIFY_EMBED_PARSER_VERSION = "1.0.0";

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
  if (start < 0) throw new ShapeChangedError("Spotify embed did not include its playlist data.");
  const contentStart = start + marker.length;
  const end = html.indexOf("</script>", contentStart);
  if (end < 0) throw new ShapeChangedError("Spotify embed playlist data was incomplete.");
  try {
    return JSON.parse(html.slice(contentStart, end));
  } catch {
    throw new ShapeChangedError("Spotify embed playlist data was unreadable.");
  }
}

export function parseSpotifyPlaylistEmbed(html: string): SpotifyPlaylistSnapshot {
  const data = nextData(html) as {
    props?: {
      pageProps?: {
        state?: {
          data?: {
            entity?: {
              id?: unknown;
              name?: unknown;
              subtitle?: unknown;
              trackList?: unknown;
            };
          };
        };
      };
    };
  };
  const entity = data.props?.pageProps?.state?.data?.entity;
  if (typeof entity?.id !== "string" || typeof entity.name !== "string" || !Array.isArray(entity.trackList)) {
    throw new ShapeChangedError("Spotify embed payload did not contain a playlist.");
  }

  const tracks = entity.trackList.flatMap((entry) => {
    const track = entry as { uri?: unknown; title?: unknown; subtitle?: unknown };
    const id = typeof track.uri === "string" ? track.uri.match(/^spotify:track:([A-Za-z0-9]+)$/)?.[1] : null;
    if (!id || typeof track.title !== "string" || typeof track.subtitle !== "string") return [];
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
    owner: typeof entity.subtitle === "string" ? entity.subtitle : "Spotify",
    url: `https://open.spotify.com/playlist/${entity.id}`,
    tracks,
  };
}
