import { prisma } from "@/lib/prisma";

function csvEscape(value: unknown): string {
  const str = value == null ? "" : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET() {
  const artists = await prisma.artist.findMany({
    orderBy: [{ priorityScore: "desc" }, { createdAt: "desc" }],
  });

  const headers = [
    "name",
    "location",
    "genre",
    "status",
    "unsigned_status",
    "priority_score",
    "spotify_popularity",
    "source",
    "created_at",
    "updated_at",
    "last_metric_at",
    "last_spotify_refresh_at",
  ];

  const rows = artists.map((a) => [
    a.name,
    a.location,
    a.genre,
    a.status,
    a.unsignedStatus,
    a.priorityScore,
    a.spotifyPopularity,
    a.source,
    a.createdAt.toISOString(),
    a.updatedAt.toISOString(),
    a.lastMetricAt?.toISOString() ?? "",
    a.lastSpotifyRefreshAt?.toISOString() ?? "",
  ]);

  const csv = [headers.join(","), ...rows.map((r) => r.map(csvEscape).join(","))].join("\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": 'attachment; filename="artists.csv"',
    },
  });
}
