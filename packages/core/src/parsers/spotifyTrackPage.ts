import { ShapeChangedError } from "./errors";

export const SPOTIFY_TRACK_PAGE_PARSER_VERSION = "1.0.0";
export const MAX_PLAYCOUNT_DEPTH = 12;

export interface SpotifyTrackArtist {
  id: string;
  name: string | null;
  isPrimary: boolean;
}

export interface SpotifyTrackPageData {
  trackId: string;
  trackName: string;
  artists: SpotifyTrackArtist[];
  artistId: string | null;
  artistName: string | null;
  albumId: string | null;
  cumulativeStreams: bigint | null;
  copyright: string | null;
}

type UnknownRecord = Record<string, unknown>;

type ArtistNode = {
  id?: unknown;
  uri?: unknown;
  profile?: { name?: unknown };
};

type ArtistGroup = {
  items?: unknown;
};

type TrackEntity = {
  id?: unknown;
  name?: unknown;
  firstArtist?: ArtistGroup;
  otherArtists?: ArtistGroup;
  albumOfTrack?: {
    id?: unknown;
    uri?: unknown;
    copyright?: { items?: Array<{ text?: unknown }> };
  };
};

function record(value: unknown): UnknownRecord | null {
  return value && typeof value === "object" ? value as UnknownRecord : null;
}

function idFromUri(value: unknown, type: string): string | null {
  if (typeof value !== "string") return null;
  return value.match(new RegExp(`^spotify:${type}:([A-Za-z0-9]+)$`))?.[1] ?? null;
}

function decodeBase64(value: string): string {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function initialState(html: string): UnknownRecord {
  const marker = '<script id="initialState" type="text/plain">';
  const start = html.indexOf(marker);
  if (start < 0) throw new ShapeChangedError("Spotify track page did not include initial state.");
  const contentStart = start + marker.length;
  const end = html.indexOf("</script>", contentStart);
  if (end < 0) throw new ShapeChangedError("Spotify track page initial state was incomplete.");
  try {
    const parsed = JSON.parse(decodeBase64(html.slice(contentStart, end)));
    const state = record(parsed);
    if (!state) throw new Error("Initial state was not an object.");
    return state;
  } catch {
    throw new ShapeChangedError("Spotify track page initial state was unreadable.");
  }
}

function artistsFromGroup(group: ArtistGroup | undefined, isPrimary: boolean): SpotifyTrackArtist[] {
  if (!Array.isArray(group?.items)) return [];
  return group.items.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const artist = item as ArtistNode;
    const id = typeof artist.id === "string" ? artist.id : idFromUri(artist.uri, "artist");
    if (!id) return [];
    return [{
      id,
      name: typeof artist.profile?.name === "string" ? artist.profile.name : null,
      isPrimary,
    }];
  });
}

function allArtists(entity: TrackEntity): SpotifyTrackArtist[] {
  const artists = new Map<string, SpotifyTrackArtist>();
  for (const artist of [...artistsFromGroup(entity.firstArtist, true), ...artistsFromGroup(entity.otherArtists, false)]) {
    const existing = artists.get(artist.id);
    artists.set(artist.id, existing ? { ...existing, isPrimary: existing.isPrimary || artist.isPrimary } : artist);
  }
  return [...artists.values()];
}

export function findPlaycount(
  value: unknown,
  trackId: string,
  depth = 0,
  visited = new WeakSet<object>()
): bigint | null {
  if (!value || typeof value !== "object" || depth > MAX_PLAYCOUNT_DEPTH) return null;
  const node = value as object;
  if (visited.has(node)) return null;
  visited.add(node);

  const current = value as UnknownRecord;
  if (
    (current.id === trackId || current.uri === `spotify:track:${trackId}`) &&
    typeof current.playcount === "string" &&
    /^\d+$/.test(current.playcount)
  ) {
    return BigInt(current.playcount);
  }

  for (const child of Object.values(current)) {
    const found = findPlaycount(child, trackId, depth + 1, visited);
    if (found != null) return found;
  }
  return null;
}

export function parseSpotifyTrackPage(html: string, trackId: string): SpotifyTrackPageData {
  const state = initialState(html);
  const entities = record(state.entities);
  const items = record(entities?.items);
  const entity = items?.[`spotify:track:${trackId}`] as TrackEntity | undefined;
  if (!entity || typeof entity.name !== "string") {
    throw new ShapeChangedError("Spotify initial state did not contain the requested track.");
  }

  const artists = allArtists(entity);
  const primaryArtist = artists.find((artist) => artist.isPrimary);
  if (!primaryArtist) throw new ShapeChangedError("Spotify initial state did not contain a primary artist.");

  const copyright = entity.albumOfTrack?.copyright?.items
    ?.map((item) => typeof item.text === "string" ? item.text : null)
    .filter((text): text is string => text != null)
    .join(" ") || null;

  return {
    trackId,
    trackName: entity.name,
    artists,
    artistId: primaryArtist.id,
    artistName: primaryArtist.name,
    albumId: typeof entity.albumOfTrack?.id === "string" ? entity.albumOfTrack.id : idFromUri(entity.albumOfTrack?.uri, "album"),
    cumulativeStreams: findPlaycount(state, trackId),
    copyright,
  };
}
