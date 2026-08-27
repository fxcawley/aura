import { CollectorRunStatus, type PrismaClient } from "@aura/db";
import { persistSpotifyTrack } from "@aura/db/spotifyTrack";
import {
  extractSpotifyPlaylistId,
  parseSpotifyPlaylistEmbed,
  type SpotifyPlaylistSnapshot,
} from "@aura/core/parsers/spotifyEmbed";

const API_BASE = "https://api.spotify.com/v1";
const TOKEN_URL = "https://accounts.spotify.com/api/token";

export class SpotifyPlaylistApiError extends Error {
  constructor(readonly status: number) {
    super(`Spotify playlist API returned HTTP ${status}.`);
    this.name = "SpotifyPlaylistApiError";
  }
}

export interface SpotifyPlaylistArtist {
  id: string;
  name: string;
  isPrimary: boolean;
}

export interface CollectedSpotifyPlaylistTrack {
  id: string;
  name: string;
  artistNames: string[];
  artists: SpotifyPlaylistArtist[];
  url: string;
}

export interface CollectedSpotifyPlaylist {
  id: string;
  name: string;
  owner: string;
  url: string;
  tracks: CollectedSpotifyPlaylistTrack[];
  collector: "spotify.playlistApi" | "spotify.playlistEmbed";
}

export interface SpotifyCredentials {
  clientId: string;
  clientSecret: string;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
export type PlaylistCollector = (input: string) => Promise<CollectedSpotifyPlaylist>;

function credentials(): SpotifyCredentials {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Missing SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET.");
  return { clientId, clientSecret };
}

function playlistFromEmbed(snapshot: SpotifyPlaylistSnapshot): CollectedSpotifyPlaylist {
  return {
    ...snapshot,
    tracks: snapshot.tracks.map((track) => ({ ...track, artists: [] })),
    collector: "spotify.playlistEmbed",
  };
}

async function accessToken({ clientId, clientSecret }: SpotifyCredentials, fetcher: FetchLike): Promise<string> {
  const response = await fetcher(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!response.ok) throw new SpotifyPlaylistApiError(response.status);
  const body = await response.json() as { access_token?: string };
  if (!body.access_token) throw new Error("Spotify token response did not include an access token.");
  return body.access_token;
}

export async function fetchOfficialSpotifyPlaylist(
  playlistId: string,
  spotifyCredentials = credentials(),
  fetcher: FetchLike = fetch
): Promise<CollectedSpotifyPlaylist> {
  const token = await accessToken(spotifyCredentials, fetcher);
  const headers = { Authorization: `Bearer ${token}` };
  const metadataResponse = await fetcher(`${API_BASE}/playlists/${playlistId}`, { headers });
  if (!metadataResponse.ok) throw new SpotifyPlaylistApiError(metadataResponse.status);
  const metadata = await metadataResponse.json() as {
    id?: string;
    name?: string;
    owner?: { display_name?: string };
    external_urls?: { spotify?: string };
  };
  if (metadata.id !== playlistId || !metadata.name) throw new Error("Spotify playlist metadata was incomplete.");

  const tracks: CollectedSpotifyPlaylistTrack[] = [];
  let next: string | null = `${API_BASE}/playlists/${playlistId}/tracks?limit=100&offset=0`;
  while (next) {
    const response = await fetcher(next, { headers });
    if (!response.ok) throw new SpotifyPlaylistApiError(response.status);
    const page = await response.json() as {
      items?: Array<{ track?: {
        id?: string;
        name?: string;
        artists?: Array<{ id?: string; name?: string }>;
        external_urls?: { spotify?: string };
      } | null }>;
      next?: string | null;
    };
    if (!Array.isArray(page.items)) throw new Error("Spotify playlist track page was incomplete.");
    for (const item of page.items) {
      const track = item.track;
      if (!track?.id || !track.name || !Array.isArray(track.artists)) continue;
      const artists = track.artists.flatMap((artist, index) => artist.id && artist.name
        ? [{ id: artist.id, name: artist.name, isPrimary: index === 0 }]
        : []);
      if (!artists.length) continue;
      tracks.push({
        id: track.id,
        name: track.name,
        artistNames: artists.map((artist) => artist.name),
        artists,
        url: track.external_urls?.spotify ?? `https://open.spotify.com/track/${track.id}`,
      });
    }
    next = page.next ?? null;
  }

  return {
    id: playlistId,
    name: metadata.name,
    owner: metadata.owner?.display_name ?? "Spotify",
    url: metadata.external_urls?.spotify ?? `https://open.spotify.com/playlist/${playlistId}`,
    tracks,
    collector: "spotify.playlistApi",
  };
}

export async function fetchSpotifyEmbedPlaylist(playlistId: string, fetcher: FetchLike = fetch): Promise<CollectedSpotifyPlaylist> {
  const response = await fetcher(`https://open.spotify.com/embed/playlist/${playlistId}`, {
    headers: {
      "User-Agent": "AuRa/0.1 (+collector)",
      Accept: "text/html",
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Spotify embed returned HTTP ${response.status}.`);
  return playlistFromEmbed(parseSpotifyPlaylistEmbed(await response.text()));
}

export async function collectSpotifyPlaylist(
  input: string,
  options: {
    fetchOfficial?: (playlistId: string) => Promise<CollectedSpotifyPlaylist>;
    fetchEmbed?: (playlistId: string) => Promise<CollectedSpotifyPlaylist>;
  } = {}
): Promise<CollectedSpotifyPlaylist> {
  const playlistId = extractSpotifyPlaylistId(input);
  if (!playlistId) throw new Error("Enter a valid Spotify playlist URL, URI, or ID.");
  try {
    return await (options.fetchOfficial ?? fetchOfficialSpotifyPlaylist)(playlistId);
  } catch (error) {
    if (!(error instanceof SpotifyPlaylistApiError) || ![403, 404].includes(error.status)) throw error;
    return (options.fetchEmbed ?? fetchSpotifyEmbedPlaylist)(playlistId);
  }
}

export async function collectAndRecordSpotifyPlaylist(
  db: Pick<PrismaClient, "artist" | "artistIdentity" | "track" | "trackArtist" | "collectorRun">,
  input: string,
  collect: PlaylistCollector = collectSpotifyPlaylist
): Promise<CollectedSpotifyPlaylist> {
  const startedAt = new Date();
  try {
    const playlist = await collect(input);
    let persisted = 0;
    for (const track of playlist.tracks) {
      if (!track.artists.length) continue;
      await persistSpotifyTrack(db, {
        id: track.id,
        title: track.name,
        artists: track.artists,
      });
      persisted += 1;
    }
    const skipped = playlist.tracks.length - persisted;
    await db.collectorRun.create({
      data: {
        collector: playlist.collector,
        status: skipped ? CollectorRunStatus.PARTIAL : CollectorRunStatus.OK,
        startedAt,
        finishedAt: new Date(),
        itemsOk: persisted,
        itemsFail: skipped,
        error: skipped ? `${skipped} tracks lacked stable Spotify artist IDs.` : null,
      },
    });
    return playlist;
  } catch (error) {
    await db.collectorRun.create({
      data: {
        collector: "spotify.playlist",
        status: CollectorRunStatus.FAILED,
        startedAt,
        finishedAt: new Date(),
        error: error instanceof Error ? error.message : "Unknown playlist collection error.",
      },
    });
    throw error;
  }
}
