import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { eligibleArtistIds } from "@/lib/eligibleArtists";
import { ScoreBadge, StatusBadge } from "@/components/badges";

export const dynamic = "force-dynamic";

export default async function DailyReviewPage() {
  const eligibleIds = await eligibleArtistIds();
  const artists = await prisma.artist.findMany({
    where: { id: { in: eligibleIds }, universeState: { in: ["CANDIDATE", "MONITORED"] } },
    include: { scores: { orderBy: { scoreDate: "desc" }, take: 1 }, identities: { take: 1 } },
    orderBy: { discoveredAt: "desc" },
  });
  const candidates = artists.filter((artist) => artist.universeState === "CANDIDATE");
  const monitored = artists.filter((artist) => artist.universeState === "MONITORED");

  const ArtistList = ({ entries }: { entries: typeof artists }) => (
    <ul className="space-y-2 text-sm">
      {entries.map((artist) => (
        <li key={artist.id} className="flex items-center justify-between gap-3 border border-edge rounded-lg px-3 py-2">
          <Link href={`/artists/${artist.id}`} className="hover:text-indigo-300">{artist.displayName}</Link>
          <div className="flex items-center gap-2">
            <StatusBadge status={artist.universeState} />
            {artist.scores[0] && <ScoreBadge score={artist.scores[0].total} />}
            <span className="text-xs text-zinc-500">{artist.identities.length ? artist.identities[0].platform : "identity pending"}</span>
          </div>
        </li>
      ))}
      {entries.length === 0 && <p className="text-zinc-500">No artists in this state.</p>}
    </ul>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Daily Review</h1>
        <p className="text-sm text-zinc-400">Review candidates, promote the leads worth monitoring, and preserve suppressions.</p>
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        <section className="card p-5"><h2 className="font-medium mb-3">Candidates ({candidates.length})</h2><ArtistList entries={candidates} /></section>
        <section className="card p-5"><h2 className="font-medium mb-3">Monitored ({monitored.length})</h2><ArtistList entries={monitored} /></section>
      </div>
    </div>
  );
}
