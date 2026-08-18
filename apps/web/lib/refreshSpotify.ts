import { Platform } from "@aura/db";
import { prisma } from "./prisma";
import { pullSpotify } from "./scrapers/spotify";

export interface SpotifyRefreshResult {
  ok: boolean;
  reason?: string;
  followers?: number;
  tracks?: number;
}

export async function refreshArtistFromSpotify(artistId: string): Promise<SpotifyRefreshResult> {
  const identity = await prisma.artistIdentity.findFirst({
    where: { artistId, platform: Platform.SPOTIFY },
  });
  if (!identity) return { ok: false, reason: "No Spotify identity is attached to this artist." };
  const pull = await pullSpotify(identity.externalId);
  const artist = await prisma.artist.findUniqueOrThrow({ where: { id: artistId } });
  await prisma.artist.update({
    where: { id: artistId },
    data: { primaryGenre: artist.primaryGenre ?? pull.artist.genres[0] ?? null },
  });
  return { ok: true, followers: pull.artist.followers, tracks: pull.tracks.length };
}
