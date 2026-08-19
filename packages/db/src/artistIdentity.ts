import { IdentityMethod, Platform, type PrismaClient } from "@prisma/client";

export interface SpotifyArtistIdentityInput {
  id: string;
  name: string | null;
  isPrimary: boolean;
}

export interface PersistedSpotifyArtistIdentity {
  artistId: string;
  externalId: string;
  isPrimary: boolean;
  created: boolean;
}

export type SpotifyArtistIdentityStore = Pick<PrismaClient, "artist" | "artistIdentity">;

function normalizeName(displayName: string): string {
  return displayName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function uniqueArtists(artists: SpotifyArtistIdentityInput[]): SpotifyArtistIdentityInput[] {
  const unique = new Map<string, SpotifyArtistIdentityInput>();
  for (const artist of artists) {
    if (!artist.id) throw new Error("Spotify artist ID is required.");
    const existing = unique.get(artist.id);
    unique.set(artist.id, {
      id: artist.id,
      name: artist.name ?? existing?.name ?? null,
      isPrimary: artist.isPrimary || existing?.isPrimary === true,
    });
  }
  return [...unique.values()];
}

export async function persistSpotifyArtistIdentities(
  db: SpotifyArtistIdentityStore,
  artists: SpotifyArtistIdentityInput[]
): Promise<PersistedSpotifyArtistIdentity[]> {
  const persisted: PersistedSpotifyArtistIdentity[] = [];
  for (const artist of uniqueArtists(artists)) {
    const existing = await db.artistIdentity.findUnique({
      where: { platform_externalId: { platform: Platform.SPOTIFY, externalId: artist.id } },
      select: { artistId: true },
    });
    if (existing) {
      persisted.push({ artistId: existing.artistId, externalId: artist.id, isPrimary: artist.isPrimary, created: false });
      continue;
    }

    const displayName = artist.name ?? `Spotify artist ${artist.id}`;
    const created = await db.artist.create({
      data: {
        displayName,
        normalizedName: normalizeName(displayName),
        identities: {
          create: {
            platform: Platform.SPOTIFY,
            externalId: artist.id,
            method: IdentityMethod.EXACT_ID,
          },
        },
      },
    });
    persisted.push({ artistId: created.id, externalId: artist.id, isPrimary: artist.isPrimary, created: true });
  }
  return persisted;
}
