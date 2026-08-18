import { UniverseState } from "@aura/db";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { ScoreBadge, StatusBadge } from "@/components/badges";
import { UNIVERSE_STATES } from "@/lib/options";
import { formatDate } from "@aura/core/date";

export const dynamic = "force-dynamic";

export default async function ArtistsPage({ searchParams }: { searchParams: Promise<{ q?: string; state?: string; genre?: string }> }) {
  const params = await searchParams;
  const query = params.q?.trim().toLocaleLowerCase();
  const requestedState = params.state?.trim();
  const universeState = requestedState && Object.values(UniverseState).includes(requestedState as UniverseState)
    ? requestedState as UniverseState
    : undefined;
  const genre = params.genre?.trim();
  const artists = await prisma.artist.findMany({
    where: {
      AND: [
        query ? { normalizedName: { contains: query } } : {},
        universeState ? { universeState } : {},
        genre ? { primaryGenre: { contains: genre, mode: "insensitive" } } : {},
      ],
    },
    include: { scores: { orderBy: { scoreDate: "desc" }, take: 1 } },
    orderBy: { discoveredAt: "desc" },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Artist Database</h1>
        <div className="flex gap-2">
          <a href="/api/export/csv" download className="btn-ghost">Export CSV</a>
          <Link href="/artists/new" className="btn-primary">Add artist</Link>
        </div>
      </div>

      <form className="card p-4 grid sm:grid-cols-4 gap-3" method="get">
        <input name="q" defaultValue={params.q} className="input" placeholder="Search name…" />
        <select name="state" defaultValue={universeState ?? ""} className="input">
          <option value="">All states</option>
          {UNIVERSE_STATES.map((state) => <option key={state} value={state}>{state.replace(/_/g, " ")}</option>)}
        </select>
        <input name="genre" defaultValue={genre} className="input" placeholder="Genre…" />
        <button className="btn-primary">Filter</button>
      </form>

      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-ink/50 text-zinc-400 text-xs uppercase">
            <tr>
              <th className="text-left px-4 py-3">Artist</th>
              <th className="px-3">Country</th>
              <th className="px-3">Genre</th>
              <th className="px-3">State</th>
              <th className="px-3">Latest score</th>
              <th className="px-3">Discovered</th>
            </tr>
          </thead>
          <tbody>
            {artists.map((artist) => (
              <tr key={artist.id} className="border-t border-edge hover:bg-edge/40">
                <td className="px-4 py-3"><Link href={`/artists/${artist.id}`} className="font-medium hover:text-indigo-300">{artist.displayName}</Link></td>
                <td className="px-3 text-center text-zinc-400">{artist.countryCode ?? "—"}</td>
                <td className="px-3 text-center text-zinc-400">{artist.primaryGenre ?? "—"}</td>
                <td className="px-3 text-center"><StatusBadge status={artist.universeState} /></td>
                <td className="px-3 text-center">{artist.scores[0] ? <ScoreBadge score={artist.scores[0].total} /> : "—"}</td>
                <td className="px-3 text-center text-zinc-500 text-xs">{formatDate(artist.discoveredAt)}</td>
              </tr>
            ))}
            {artists.length === 0 && <tr><td colSpan={6} className="text-center text-zinc-500 py-10">No artists match.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
