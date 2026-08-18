import { prisma } from "@/lib/prisma";

function csvEscape(value: unknown): string {
  const str = value == null ? "" : String(value);
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export async function GET() {
  const artists = await prisma.artist.findMany({
    include: { identities: true, scores: { orderBy: { scoreDate: "desc" }, take: 1 } },
    orderBy: { discoveredAt: "desc" },
  });
  const headers = ["display_name", "normalized_name", "country_code", "primary_genre", "universe_state", "identities", "latest_score", "discovered_at"];
  const rows = artists.map((artist) => [
    artist.displayName,
    artist.normalizedName,
    artist.countryCode,
    artist.primaryGenre,
    artist.universeState,
    artist.identities.map((identity) => `${identity.platform}:${identity.externalId}`).join("; "),
    artist.scores[0]?.total ?? "",
    artist.discoveredAt.toISOString(),
  ]);
  const csv = [headers.join(","), ...rows.map((row) => row.map(csvEscape).join(","))].join("\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": 'attachment; filename="artists.csv"',
    },
  });
}
