import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@aura/core/date";
import { ingestSpotifyPlaylist } from "@/lib/discovery/ingestSpotifyPlaylist";

export const dynamic = "force-dynamic";

export default async function DiscoveryPage() {
  async function collect(formData: FormData) {
    "use server";
    const url = formData.get("url");
    if (typeof url !== "string" || !url.trim()) throw new Error("Playlist URL is required");
    await ingestSpotifyPlaylist(url.trim());
    revalidatePath("/discovery");
    redirect("/discovery");
  }

  const [sources, candidates] = await Promise.all([
    prisma.discoverySource.findMany({
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { events: true } } },
    }),
    prisma.discoveryEvent.findMany({
      orderBy: { firstSeenAt: "desc" },
      include: { source: { select: { name: true } } },
      take: 250,
    }),
  ]);

  const artists = new Map<string, typeof candidates>();
  for (const candidate of candidates) {
    if (!candidate.artistName) continue;
    const key = candidate.artistName.toLocaleLowerCase();
    artists.set(key, [...(artists.get(key) ?? []), candidate]);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Artist Discovery</h1>
        <p className="text-sm text-zinc-400">
          Collect artist candidates from a public Spotify playlist.
        </p>
      </div>

      <form action={collect} className="flex gap-3 max-w-3xl">
        <input
          name="url"
          required
          className="input"
          placeholder="https://open.spotify.com/playlist/..."
        />
        <button className="btn-primary whitespace-nowrap">Collect playlist</button>
      </form>

      <section>
        <h2 className="font-medium mb-3">Sources</h2>
        <div className="grid md:grid-cols-2 gap-3">
          {sources.map((source) => (
            <div key={source.id} className="card p-4">
              <div className="flex justify-between gap-3">
                <div>
                  <div className="font-medium">{source.name}</div>
                  <div className="text-xs text-zinc-500">
                    {source._count.events} candidate appearances
                  </div>
                </div>
                <span className={source.lastError ? "text-rose-400 text-xs" : "text-emerald-400 text-xs"}>
                  {source.lastError ? "Failed" : "Healthy"}
                </span>
              </div>
              <div className="text-xs text-zinc-500 mt-2">
                Last success: {formatDate(source.lastSuccessAt)}
              </div>
            </div>
          ))}
          {sources.length === 0 && <p className="text-sm text-zinc-500">No sources collected yet.</p>}
        </div>
      </section>

      <section>
        <h2 className="font-medium mb-3">Artists found ({artists.size})</h2>
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-ink/50 text-zinc-400 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3">Artist</th>
                <th className="text-left px-4">Found on</th>
                <th className="text-left px-4">Evidence</th>
                <th className="px-4">First seen</th>
              </tr>
            </thead>
            <tbody>
              {[...artists.values()].map((appearances) => {
                const candidate = appearances[0];
                return (
                  <tr key={candidate.artistName} className="border-t border-edge">
                    <td className="px-4 py-3 font-medium">{candidate.artistName}</td>
                    <td className="px-4 text-zinc-400">{candidate.source.name}</td>
                    <td className="px-4">
                      <a
                        href={candidate.evidenceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-indigo-400 hover:underline"
                      >
                        {candidate.title}
                      </a>
                      {appearances.length > 1 && (
                        <span className="text-zinc-500 ml-2">+{appearances.length - 1}</span>
                      )}
                    </td>
                    <td className="px-4 text-center text-xs text-zinc-500">
                      {formatDate(candidate.firstSeenAt)}
                    </td>
                  </tr>
                );
              })}
              {artists.size === 0 && (
                <tr><td colSpan={4} className="text-center py-10 text-zinc-500">No artists found yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
