import { prisma } from "./prisma";

export async function eligibleArtistIds(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "v_eligible_artist"`;
  return rows.map((row) => row.id);
}
