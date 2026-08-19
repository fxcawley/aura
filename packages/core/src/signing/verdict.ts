import type { DerivedSigningVerdict, SigningEvidenceForVerdict, SigningVerdict } from "./types";

const HALF_LIFE_DAYS = 365;

function recencyWeight(observedAt: Date, now: Date): number {
  const ageDays = Math.max(0, (now.getTime() - observedAt.getTime()) / 86_400_000);
  return Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
}

function strength(verdict: SigningVerdict): number {
  switch (verdict) {
    case "MAJOR": return 1;
    case "INDIE_LABEL": return 0.8;
    case "SERVICES_DISTRIBUTOR": return 0.35;
    case "SELF_RELEASED": return -0.75;
    case "AMBIGUOUS": return 0;
  }
}

export function deriveSigningVerdict(
  evidence: SigningEvidenceForVerdict[],
  now = new Date()
): DerivedSigningVerdict {
  if (!evidence.length) return { verdict: "AMBIGUOUS", confidence: 0, reasons: ["No signing evidence is available."] };

  const weighted = evidence.map((item) => ({
    item,
    weight: item.confidence * recencyWeight(item.observedAt, now),
    score: strength(item.verdict) * item.confidence * recencyWeight(item.observedAt, now),
  }));
  const signedScore = weighted.filter(({ item }) => item.verdict === "MAJOR" || item.verdict === "INDIE_LABEL").reduce((sum, item) => sum + item.score, 0);
  const selfReleasedScore = -weighted.filter(({ item }) => item.verdict === "SELF_RELEASED").reduce((sum, item) => sum + item.score, 0);
  const newest = [...weighted].sort((left, right) => right.item.observedAt.getTime() - left.item.observedAt.getTime())[0];
  const reasons = [...weighted]
    .sort((left, right) => right.item.observedAt.getTime() - left.item.observedAt.getTime())
    .map(({ item }) => `${item.verdict} evidence from ${item.observedAt.toISOString().slice(0, 10)} (${item.subjectRef ?? "unscoped"}).`);

  if (signedScore >= Math.max(0.5, selfReleasedScore * 1.2)) {
    const labelEvidence = weighted
      .filter(({ item }) => item.verdict === "MAJOR" || item.verdict === "INDIE_LABEL")
      .sort((left, right) => right.weight - left.weight)[0];
    return {
      verdict: labelEvidence.item.verdict === "MAJOR" ? "MAJOR" : "INDIE_LABEL",
      confidence: Math.min(1, signedScore),
      reasons,
    };
  }
  if (selfReleasedScore >= 0.5 && signedScore < 0.5) {
    return { verdict: "SELF_RELEASED", confidence: Math.min(1, selfReleasedScore), reasons };
  }
  return {
    verdict: newest.item.verdict === "SERVICES_DISTRIBUTOR" ? "SERVICES_DISTRIBUTOR" : "AMBIGUOUS",
    confidence: Math.min(1, newest.weight),
    reasons,
  };
}
