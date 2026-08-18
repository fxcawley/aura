// Priority Chart thresholds
export const PRIORITY_CHART_MIN = 60; // only show >= this on the main chart
export const THRESHOLDS = {
  HIGH: 80,
  MONITOR: 60,
  WATCHLIST: 40,
};

export function tierForScore(score: number): string {
  if (score >= THRESHOLDS.HIGH) return "High Priority";
  if (score >= THRESHOLDS.MONITOR) return "Monitor Closely";
  if (score >= THRESHOLDS.WATCHLIST) return "Watchlist";
  return "Stored Internally";
}

export function recommendedActionForScore(score: number): string {
  if (score >= 80) return "Reach out immediately";
  if (score >= 60) return "Monitor closely / research contact";
  if (score >= 40) return "Watch for another data point";
  return "Store internally";
}
