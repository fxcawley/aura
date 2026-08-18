import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { eligibleArtistIds } from "@/lib/eligibleArtists";
import { ScoreBadge, StatusBadge } from "@/components/badges";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const eligibleIds = await eligibleArtistIds();
  const [recentArtists, stateGroups] = await Promise.all([
    prisma.artist.findMany({
      where: { id: { in: eligibleIds } },
      include: { scores: { orderBy: { scoreDate: "desc" }, take: 1 }, identities: { take: 3 } },
      orderBy: { discoveredAt: "desc" },
      take: 12,
    }),
    prisma.artist.groupBy({ where: { id: { in: eligibleIds } }, by: ["universeState"], _count: { _all: true } }),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Artist Universe</h1>
          <p className="text-sm text-zinc-400">Candidates are persistent records keyed by verified platform identity.</p>
        </div>
        <Link href="/artists/new" className="btn-primary">Add artist</Link>
      </div>

      <div className="flex flex-wrap gap-3">
        {stateGroups.map((group) => (
          <div key={group.universeState} className="card px-4 py-2">
            <div className="text-xs text-zinc-400">{group.universeState.replace(/_/g, " ")}</div>
            <div className="text-xl font-semibold">{group._count._all}</div>
          </div>
        ))}
      </div>

      <section className="card p-0 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-edge">
          <h2 className="font-medium">Recently discovered</h2>
          <Link href="/artists" className="text-sm text-indigo-400 hover:underline">View all artists</Link>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-ink/50 text-zinc-400 text-xs uppercase">
            <tr>
              <th className="text-left px-4 py-3">Artist</th>
              <th className="px-3">State</th>
              <th className="px-3">Genre</th>
              <th className="px-3">Identities</th>
              <th className="px-3">Latest score</th>
            </tr>
          </thead>
          <tbody>
            {recentArtists.map((artist) => (
              <tr key={artist.id} className="border-t border-edge hover:bg-edge/40">
                <td className="px-4 py-3"><Link href={`/artists/${artist.id}`} className="font-medium hover:text-indigo-300">{artist.displayName}</Link></td>
                <td className="px-3 text-center"><StatusBadge status={artist.universeState} /></td>
                <td className="px-3 text-center text-zinc-400">{artist.primaryGenre ?? "—"}</td>
                <td className="px-3 text-center text-zinc-400">{artist.identities.length}</td>
                <td className="px-3 text-center">{artist.scores[0] ? <ScoreBadge score={artist.scores[0].total} /> : "—"}</td>
              </tr>
            ))}
            {recentArtists.length === 0 && <tr><td colSpan={5} className="text-center text-zinc-500 py-10">No artists in the universe yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
