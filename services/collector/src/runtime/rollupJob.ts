import { rollupMetricDays } from "@aura/core/rollup";
import { ObservationSubjectType, type PrismaClient } from "@aura/db";

const SPOTIFY_PLAYCOUNT = "spotify.track.playcount";

export async function persistSpotifyDailyMetrics(
  db: Pick<PrismaClient, "observation" | "metricDaily">
): Promise<{ rows: number; anomalies: number }> {
  const observations = await db.observation.findMany({
    where: {
      subjectType: ObservationSubjectType.TRACK,
      metric: SPOTIFY_PLAYCOUNT,
      trackId: { not: null },
    },
    orderBy: { observedAt: "asc" },
    select: {
      subjectType: true,
      subjectId: true,
      trackId: true,
      metric: true,
      valueNum: true,
      valueKind: true,
      observedAt: true,
    },
  });
  const result = rollupMetricDays(observations);

  for (const row of result.rows) {
    await db.metricDaily.upsert({
      where: {
        subjectType_subjectId_metric_day: {
          subjectType: ObservationSubjectType.TRACK,
          subjectId: row.subjectId,
          metric: row.metric,
          day: row.day,
        },
      },
      create: {
        subjectType: ObservationSubjectType.TRACK,
        subjectId: row.subjectId,
        trackId: row.trackId,
        metric: row.metric,
        day: row.day,
        value: row.value,
        valueFloat: null,
        delta1d: row.delta1d,
        delta7d: row.delta7d,
        velocity: row.velocity,
        accel: row.accel,
        obsCount: row.obsCount,
        isImputed: row.isImputed,
        lastObservedAt: row.lastObservedAt,
      },
      update: {
        trackId: row.trackId,
        value: row.value,
        valueFloat: null,
        delta1d: row.delta1d,
        delta7d: row.delta7d,
        velocity: row.velocity,
        accel: row.accel,
        obsCount: row.obsCount,
        isImputed: row.isImputed,
        lastObservedAt: row.lastObservedAt,
      },
    });
  }

  return { rows: result.rows.length, anomalies: result.anomalies.length };
}
