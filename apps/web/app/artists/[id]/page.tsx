import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ArtistControls } from "@/components/ArtistControls";
import { ContactForm, IdentityForm, SigningEvidenceForm } from "@/components/ProfileForms";
import { ScoreBadge, StatusBadge, VerdictBadge } from "@/components/badges";
import { SpotifyRefreshButton } from "@/components/SpotifyRefreshButton";
import { formatDate } from "@aura/core/date";

export const dynamic = "force-dynamic";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card p-5 space-y-3"><h2 className="font-medium">{title}</h2>{children}</section>;
}

export default async function ArtistProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const artist = await prisma.artist.findUnique({
    where: { id },
    include: {
      identities: true,
      accounts: true,
      evidence: { orderBy: { observedAt: "desc" } },
      contacts: { orderBy: { observedAt: "desc" } },
      scores: { orderBy: { scoreDate: "desc" }, take: 20 },
      suppressions: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!artist) notFound();
  const latestScore = artist.scores[0];

  return (
    <div className="space-y-6">
      <Link href="/artists" className="text-sm text-zinc-400 hover:text-zinc-200">← Artist database</Link>
      <div className="card p-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{artist.displayName}</h1>
          <p className="text-sm text-zinc-400">{artist.primaryGenre ?? "Genre pending"} · {artist.countryCode ?? "Country pending"}</p>
          <p className="text-xs text-zinc-500 mt-1">Discovered {formatDate(artist.discoveredAt)} · normalized as {artist.normalizedName}</p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={artist.universeState} />
          {latestScore && <ScoreBadge score={latestScore.total} />}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ArtistControls artistId={artist.id} universeState={artist.universeState} />
        <SpotifyRefreshButton artistId={artist.id} />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          <Section title="Platform identities">
            <IdentityForm artistId={artist.id} />
            <ul className="space-y-2 text-sm">
              {artist.identities.map((identity) => <li key={identity.id} className="border border-edge rounded-lg p-3"><span className="font-medium">{identity.platform}</span><span className="text-zinc-400"> · {identity.externalId}</span><span className="text-xs text-zinc-500 ml-2">{identity.method} · {identity.confidence.toFixed(2)}</span></li>)}
              {artist.identities.length === 0 && <li className="text-zinc-500">No exact platform identities yet.</li>}
            </ul>
          </Section>

          <Section title="Signing evidence">
            <SigningEvidenceForm artistId={artist.id} />
            <ul className="space-y-2 text-sm">
              {artist.evidence.map((evidence) => <li key={evidence.id.toString()} className="border border-edge rounded-lg p-3"><div className="flex items-center justify-between gap-2"><VerdictBadge verdict={evidence.verdict} /><span className="text-xs text-zinc-500">{evidence.kind.replace(/_/g, " ")} · {formatDate(evidence.observedAt)}</span></div><p className="mt-2 text-zinc-300 whitespace-pre-wrap">{evidence.rawText}</p><a href={evidence.sourceUrl} target="_blank" rel="noreferrer" className="text-xs text-indigo-400 hover:underline">source</a></li>)}
              {artist.evidence.length === 0 && <li className="text-zinc-500">No signing evidence yet.</li>}
            </ul>
          </Section>

          <Section title="Candidate scores">
            <ul className="space-y-2 text-sm">
              {artist.scores.map((score) => <li key={score.id.toString()} className="border border-edge rounded-lg p-3 flex items-start justify-between gap-3"><div><div className="font-medium">{score.scoreVersion}</div><div className="text-xs text-zinc-500">{formatDate(score.scoreDate)} · percentile {Math.round(score.cohortPct * 100)}</div>{score.scoreVersion === "spotify-momentum-v0" && <div className="text-xs text-amber-300 mt-1">Provisional until 14 days of history and coverage checks are complete.</div>}{Array.isArray(score.explanation) && <ul className="text-xs text-zinc-400 mt-2 space-y-1">{score.explanation.map((reason, index) => <li key={index}>{String(reason)}</li>)}</ul>}</div><ScoreBadge score={score.total} /></li>)}
              {artist.scores.length === 0 && <li className="text-zinc-500">No real momentum score yet. Two collection days are required.</li>}
            </ul>
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="Contact candidates">
            <ContactForm artistId={artist.id} />
            <ul className="space-y-2 text-sm">
              {artist.contacts.map((contact) => <li key={contact.id} className="border border-edge rounded-lg p-3"><div className="font-medium">{contact.channel.replace(/_/g, " ")} · {contact.value}</div><div className="text-xs text-zinc-500">{contact.sourceKind.replace(/_/g, " ")} · confidence {contact.confidence.toFixed(2)}</div><a href={contact.sourceUrl} target="_blank" rel="noreferrer" className="text-xs text-indigo-400 hover:underline">source</a></li>)}
              {artist.contacts.length === 0 && <li className="text-zinc-500">No contact candidates yet.</li>}
            </ul>
          </Section>

          <Section title="Observed social accounts">
            <ul className="space-y-2 text-sm">
              {artist.accounts.map((account) => <li key={account.id} className="border border-edge rounded-lg p-3"><div className="font-medium">{account.platform} · {account.handle}</div><div className="text-xs text-zinc-500">{account.kind} · {account.isPrivate ? "private" : "public"}</div></li>)}
              {artist.accounts.length === 0 && <li className="text-zinc-500">No social accounts attached.</li>}
            </ul>
          </Section>

          <Section title="Suppressions">
            <ul className="space-y-2 text-sm">
              {artist.suppressions.map((suppression) => <li key={suppression.id} className="border border-edge rounded-lg p-3"><div className="font-medium">{suppression.reason.replace(/_/g, " ")}</div><div className="text-xs text-zinc-500">{suppression.createdBy} · {formatDate(suppression.createdAt)}{suppression.expiresAt ? ` · expires ${formatDate(suppression.expiresAt)}` : ""}</div>{suppression.note && <p className="mt-1 text-zinc-400">{suppression.note}</p>}</li>)}
              {artist.suppressions.length === 0 && <li className="text-zinc-500">No suppressions recorded.</li>}
            </ul>
          </Section>
        </div>
      </div>
    </div>
  );
}
