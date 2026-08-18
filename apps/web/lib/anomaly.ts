import { detectBreakout, type AnomalyResult } from "@aura/core/anomaly";
import { addDays, startOfUtcDay } from "@aura/core/date";
import { prisma } from "./prisma";

export type { AnomalyResult };

const ANALYSIS_WINDOW_DAYS = 14;

export async function detectBreakoutForArtist(artistId: string, day = startOfUtcDay()): Promise<AnomalyResult> {
  const start = addDays(day, -(ANALYSIS_WINDOW_DAYS - 1));
  const scores = await prisma.candidateScore.findMany({
    where: { artistId, scoreDate: { gte: start, lte: day } },
    orderBy: { scoreDate: "asc" },
    select: { scoreDate: true, total: true },
  });
  return detectBreakout({
    scores: scores.map((score) => ({ scoreDate: score.scoreDate, totalScore: score.total })),
    metrics: [],
    tracks: [],
  });
}
