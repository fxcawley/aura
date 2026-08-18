import { tierForScore } from "@aura/core/constants";

const STATUS_COLORS: Record<string, string> = {
  CANDIDATE: "bg-sky-500/15 text-sky-300",
  MONITORED: "bg-amber-500/15 text-amber-300",
  SUPPRESSED: "bg-zinc-700/30 text-zinc-500",
};

const VERDICT_COLORS: Record<string, string> = {
  MAJOR: "bg-rose-500/15 text-rose-300",
  INDIE_LABEL: "bg-amber-500/15 text-amber-300",
  SERVICES_DISTRIBUTOR: "bg-zinc-500/15 text-zinc-300",
  SELF_RELEASED: "bg-emerald-500/15 text-emerald-300",
  AMBIGUOUS: "bg-zinc-500/15 text-zinc-400",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${STATUS_COLORS[status] ?? "bg-zinc-500/15 text-zinc-400"}`}>{status.replace(/_/g, " ")}</span>;
}

export function VerdictBadge({ verdict }: { verdict: string }) {
  return <span className={`badge ${VERDICT_COLORS[verdict] ?? "bg-zinc-500/15 text-zinc-400"}`}>{verdict.replace(/_/g, " ")}</span>;
}

export function ScoreBadge({ score }: { score: number }) {
  const color =
    score >= 80
      ? "bg-rose-500/20 text-rose-200 border-rose-500/40"
      : score >= 60
        ? "bg-amber-500/20 text-amber-200 border-amber-500/40"
        : score >= 40
          ? "bg-sky-500/20 text-sky-200 border-sky-500/40"
          : "bg-zinc-600/20 text-zinc-300 border-zinc-600/40";
  return (
    <span className={`inline-flex flex-col items-center rounded-lg border px-3 py-1 ${color}`}>
      <span className="text-lg font-bold leading-none">{score.toFixed(1)}</span>
      <span className="text-[10px] uppercase tracking-wide opacity-80">{tierForScore(score)}</span>
    </span>
  );
}
