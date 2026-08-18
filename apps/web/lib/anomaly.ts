import { detectBreakout, type AnomalyResult } from "@aura/core/anomaly";
import { addDays, startOfUtcDay } from "@aura/core/date";
import { prisma } from "./prisma";

export type { AnomalyResult };

const ANALYSIS_WINDOW_DAYS = 14;

export async function detectBreakoutForArtist(
  artistId: string,
  day = startOfUtcDay()
): Promise<AnomalyResult> {
  const start = addDays(day, -(ANALYSIS_WINDOW_DAYS - 1));
  const [scores, metrics, tracks] = await Promise.all([
    prisma.dailyScore.findMany({
      where: { artistId, scoreDate: { gte: start, lte: day } },
      orderBy: { scoreDate: "asc" },
    }),
    prisma.metricSnapshot.findMany({
      where: { artistId, snapshotDate: { gte: start, lte: day } },
      orderBy: { snapshotDate: "asc" },
    }),
    prisma.track.findMany({
      where: { artistId },
      include: {
        snapshots: {
          where: { snapshotDate: { gte: start, lte: day } },
          orderBy: { snapshotDate: "asc" },
        },
      },
    }),
  ]);

  return detectBreakout({ scores, metrics, tracks });
}
