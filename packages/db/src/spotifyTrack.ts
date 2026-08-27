import { Platform, type PrismaClient } from "@prisma/client";
import {
  persistSpotifyArtistIdentities,
  type SpotifyArtistIdentityInput,
} from "./artistIdentity";

export interface SpotifyTrackInput {
  id: string;
  title: string;
  albumId?: string | null;
  artists: SpotifyArtistIdentityInput[];
}

export type SpotifyTrackStore = Pick<PrismaClient, "artist" | "artistIdentity" | "track" | "trackArtist">;

export async function persistSpotifyTrack(db: SpotifyTrackStore, input: SpotifyTrackInput) {
  if (!input.id) throw new Error("Spotify track ID is required.");
  if (!input.artists.length) throw new Error("At least one credited artist is required.");

  const artists = await persistSpotifyArtistIdentities(db, input.artists);
  const existing = await db.track.findUnique({
    where: { platform_externalId: { platform: Platform.SPOTIFY, externalId: input.id } },
    select: { id: true },
  });
  const track = await db.track.upsert({
    where: { platform_externalId: { platform: Platform.SPOTIFY, externalId: input.id } },
    create: {
      platform: Platform.SPOTIFY,
      externalId: input.id,
      title: input.title,
      albumExternalId: input.albumId ?? null,
    },
    update: {
      title: input.title,
      ...(input.albumId ? { albumExternalId: input.albumId } : {}),
    },
  });

  for (const artist of artists) {
    await db.trackArtist.upsert({
      where: { trackId_artistId: { trackId: track.id, artistId: artist.artistId } },
      create: { trackId: track.id, artistId: artist.artistId, isPrimary: artist.isPrimary },
      update: artist.isPrimary ? { isPrimary: true } : {},
    });
  }

  return { track, artists, created: existing == null };
}
