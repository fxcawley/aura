import { eligibleArtistIds } from "./eligibleArtists";
import { prisma } from "./prisma";

export interface RecalcResult {
  artistId: string;
  name: string;
  totalScore: number;
  prevScore: number | null;
  alertsCreated: string[];
}

export async function recalcArtist(artistId: string, _day?: Date): Promise<RecalcResult> {
  const artist = await prisma.artist.findUniqueOrThrow({
    where: { id: artistId },
    include: { scores: { orderBy: { scoreDate: "desc" }, take: 2 } },
  });
  return {
    artistId,
    name: artist.displayName,
    totalScore: artist.scores[0]?.total ?? 0,
    prevScore: artist.scores[1]?.total ?? null,
    alertsCreated: [],
  };
}

export async function recalcAll(_day?: Date): Promise<RecalcResult[]> {
  const eligibleIds = await eligibleArtistIds();
  const artists = await prisma.artist.findMany({
    where: { id: { in: eligibleIds } },
    include: { scores: { orderBy: { scoreDate: "desc" }, take: 2 } },
  });
  return artists.map((artist) => ({
    artistId: artist.id,
    name: artist.displayName,
    totalScore: artist.scores[0]?.total ?? 0,
    prevScore: artist.scores[1]?.total ?? null,
    alertsCreated: [],
  }));
}
