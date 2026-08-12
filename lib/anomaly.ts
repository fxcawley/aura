// Statistical anomaly detection for A&R breakouts.
//
// The goal is to flag artists whose recent growth is unusual relative to their
// own baseline *before* the headline score necessarily catches up. This is
// especially important for TikTok-driven artists whose Spotify catalog may
// still be small or whose follower count is still low.
//
// The math is intentionally simple: median baselines, percentage jumps, and
// z-scores. More sophisticated models (ARIMA, changepoint detection, cohort
// percentiles) can be swapped in here without touching the rest of the app.

import { prisma } from "./prisma";
import { startOfUtcDay, addDays } from "./date";

export interface AnomalyResult {
  score: number; // 0-100 composite breakout score
  isAnomaly: boolean;
  reasons: string[];
}

const ANALYSIS_WINDOW_DAYS = 14;
const RECENT_WINDOW_DAYS = 3;
const BREAKOUT_THRESHOLD = 70;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  const variance = values.reduce((acc, v) => acc + Math.pow(v - m, 2), 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function zScore(latest: number, values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  const s = stdDev(values);
  if (s === 0) return 0;
  return (latest - m) / s;
}

function pctJump(latest: number, baseline: number): number {
  if (baseline === 0) return latest > 0 ? Infinity : 0;
  return ((latest - baseline) / baseline) * 100;
}

function latestAndBaseline(rows: { value: number; date: Date }[]): { latest: number; baseline: number } | null {
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) => +b.date - +a.date);
  const latest = sorted[0].value;
  const recent = sorted.slice(1, 1 + RECENT_WINDOW_DAYS).map((r) => r.value);
  if (recent.length === 0) return null;
  const baseline = median(recent);
  return { latest, baseline };
}

export async function detectBreakout(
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

  const reasons: string[] = [];
  let score = 0;

  // 1) Score acceleration: is the latest total score jumping vs the recent median?
  if (scores.length >= 4) {
    const latestScore = scores[scores.length - 1].totalScore;
    const previousScores = scores.slice(0, scores.length - 1).map((s) => s.totalScore);
    const baselineScore = median(previousScores);
    const jump = pctJump(latestScore, baselineScore);
    const z = zScore(latestScore, previousScores);
    if (jump >= 20 && latestScore >= 50) {
      score += 30;
      reasons.push(`total score ${latestScore} is +${jump.toFixed(0)}% vs recent median (${baselineScore})`);
    } else if (z >= 1.5 && latestScore >= 40) {
      score += 20;
      reasons.push(`total score z-score ${z.toFixed(1)} — accelerating faster than usual`);
    }
  }

  // 2) Per-platform metric explosions (followers, likes, views, UGC creates, streams).
  const metricFields: { key: keyof typeof metrics[0]; label: string; platform: string; minAbs: number }[] = [
    { key: "followers", label: "followers", platform: "SPOTIFY", minAbs: 500 },
    { key: "monthlyListeners", label: "monthly listeners", platform: "SPOTIFY", minAbs: 1000 },
    { key: "followers", label: "followers", platform: "TIKTOK", minAbs: 1000 },
    { key: "totalLikes", label: "total likes", platform: "TIKTOK", minAbs: 5000 },
    { key: "avgRecentPostViews", label: "avg post views", platform: "TIKTOK", minAbs: 10000 },
    { key: "ugcCreates", label: "UGC creates", platform: "TIKTOK", minAbs: 50 },
    { key: "followers", label: "followers", platform: "INSTAGRAM", minAbs: 500 },
    { key: "avgRecentPostViews", label: "avg reel views", platform: "INSTAGRAM", minAbs: 5000 },
    { key: "catalogStreams", label: "catalog streams", platform: "SPOTIFY", minAbs: 5000 },
  ];

  for (const { key, label, platform, minAbs } of metricFields) {
    const rows = metrics
      .filter((m) => m.platform === platform && m[key] != null && (m[key] as number) > 0)
      .map((m) => ({ value: m[key] as number, date: m.snapshotDate }));
    const result = latestAndBaseline(rows);
    if (!result) continue;
    const { latest, baseline } = result;
    const jump = pctJump(latest, baseline);
    if (latest - baseline >= minAbs && jump >= 50) {
      score += 25;
      reasons.push(`${platform.toLowerCase()} ${label} ${latest.toLocaleString()} is +${jump.toFixed(0)}% vs recent median`);
    }
  }

  // 3) Track-level stream spikes.
  for (const track of tracks) {
    const rows = track.snapshots
      .filter((s): s is typeof track.snapshots[0] & { streams: number } => s.streams != null && s.streams > 0)
      .map((s) => ({ value: s.streams, date: s.snapshotDate }));
    const result = latestAndBaseline(rows);
    if (!result) continue;
    const { latest, baseline } = result;
    const jump = pctJump(latest, baseline);
    if (latest >= 10000 && jump >= 100) {
      score += 30;
      reasons.push(`track "${track.name}" streams ${latest.toLocaleString()} is +${jump.toFixed(0)}% vs recent median`);
    }
  }

  const clamped = Math.min(100, score);
  return {
    score: clamped,
    isAnomaly: clamped >= BREAKOUT_THRESHOLD,
    reasons,
  };
}
