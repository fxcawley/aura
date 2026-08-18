import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { eligibleArtistIds } from "@/lib/eligibleArtists";
import { StatusBadge } from "@/components/badges";
import { formatDate } from "@aura/core/date";

export const dynamic = "force-dynamic";

export default async function DiscoveryPage() {
  const eligibleIds = await eligibleArtistIds();
  const artists = await prisma.artist.findMany({
    where: { id: { in: eligibleIds }, universeState: "CANDIDATE" },
    include: { identities: true },
    orderBy: { discoveredAt: "desc" },
    take: 250,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Artist Discovery</h1>
        <p className="text-sm text-zinc-400">Candidates enter the persistent universe before collection and scoring begin.</p>
      </div>
      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-ink/50 text-zinc-400 text-xs uppercase">
            <tr><th className="text-left px-4 py-3">Artist</th><th className="px-3">Identity</th><th className="px-3">Genre</th><th className="px-3">State</th><th className="px-3">Discovered</th></tr>
          </thead>
          <tbody>
            {artists.map((artist) => (
              <tr key={artist.id} className="border-t border-edge hover:bg-edge/40">
                <td className="px-4 py-3"><Link href={`/artists/${artist.id}`} className="font-medium hover:text-indigo-300">{artist.displayName}</Link></td>
                <td className="px-3 text-center text-zinc-400">{artist.identities.map((identity) => `${identity.platform}:${identity.externalId}`).join(", ") || "pending"}</td>
                <td className="px-3 text-center text-zinc-400">{artist.primaryGenre ?? "—"}</td>
                <td className="px-3 text-center"><StatusBadge status={artist.universeState} /></td>
                <td className="px-3 text-center text-xs text-zinc-500">{formatDate(artist.discoveredAt)}</td>
              </tr>
            ))}
            {artists.length === 0 && <tr><td colSpan={5} className="text-center py-10 text-zinc-500">No candidates have been discovered yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
