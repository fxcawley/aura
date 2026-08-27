import { addDays, startOfUtcDay } from "./date";

export type MetricValueKind = "COUNTER" | "GAUGE";

export interface RollupObservation {
  subjectType: string;
  subjectId: string;
  trackId?: string | null;
  metric: string;
  valueNum: bigint | null;
  valueKind: MetricValueKind;
  observedAt: Date;
}

export interface MetricDailyRollup {
  subjectType: string;
  subjectId: string;
  trackId: string | null;
  metric: string;
  day: Date;
  value: bigint | null;
  delta1d: bigint | null;
  delta7d: bigint | null;
  velocity: number | null;
  accel: number | null;
  obsCount: number;
  isImputed: boolean;
  lastObservedAt: Date;
}

export interface CounterRegressionAnomaly {
  kind: "COUNTER_REGRESSION";
  subjectType: string;
  subjectId: string;
  metric: string;
  day: Date;
  previousValue: bigint;
  currentValue: bigint;
}

export interface RollupResult {
  rows: MetricDailyRollup[];
  anomalies: CounterRegressionAnomaly[];
}

type DayObservation = {
  day: Date;
  observation: RollupObservation;
  obsCount: number;
};

function groupKey(observation: Pick<RollupObservation, "subjectType" | "subjectId" | "metric">): string {
  return [observation.subjectType, observation.subjectId, observation.metric].join("\u0000");
}

function dayKey(day: Date): string {
  return day.toISOString();
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function delta(current: bigint | null, previous: bigint | null): { value: bigint | null; regression: boolean } {
  if (current == null || previous == null) return { value: null, regression: false };
  if (current < previous) return { value: null, regression: true };
  return { value: current - previous, regression: false };
}

export function rollupMetricDays(observations: RollupObservation[]): RollupResult {
  const groups = new Map<string, RollupObservation[]>();
  for (const observation of observations) {
    const key = groupKey(observation);
    groups.set(key, [...(groups.get(key) ?? []), observation]);
  }

  const rows: MetricDailyRollup[] = [];
  const anomalies: CounterRegressionAnomaly[] = [];

  for (const group of groups.values()) {
    const sorted = [...group].sort((left, right) => left.observedAt.getTime() - right.observedAt.getTime());
    const days = new Map<string, DayObservation>();
    for (const observation of sorted) {
      const day = startOfUtcDay(observation.observedAt);
      const key = dayKey(day);
      const existing = days.get(key);
      days.set(key, {
        day,
        observation,
        obsCount: (existing?.obsCount ?? 0) + 1,
      });
    }

    const daily = [...days.values()].sort((left, right) => left.day.getTime() - right.day.getTime());
    const rowsForGroup: MetricDailyRollup[] = [];
    const byDay = new Map(daily.map((entry) => [dayKey(entry.day), entry]));

    for (const entry of daily) {
      const { observation } = entry;
      const previous1d = byDay.get(dayKey(addDays(entry.day, -1)))?.observation;
      const previous7d = byDay.get(dayKey(addDays(entry.day, -7)))?.observation;
      const oneDay = observation.valueKind === "COUNTER"
        ? delta(observation.valueNum, previous1d?.valueNum ?? null)
        : { value: null, regression: false };
      const sevenDay = observation.valueKind === "COUNTER"
        ? delta(observation.valueNum, previous7d?.valueNum ?? null)
        : { value: null, regression: false };
      const regressionPrevious = oneDay.regression
        ? previous1d?.valueNum ?? null
        : sevenDay.regression
          ? previous7d?.valueNum ?? null
          : null;
      const elapsedHours = previous1d
        ? (observation.observedAt.getTime() - previous1d.observedAt.getTime()) / 3_600_000
        : null;
      const velocity = oneDay.value != null && elapsedHours != null && elapsedHours > 0
        ? Number(oneDay.value) / (elapsedHours / 24)
        : null;
      const previousVelocities = rowsForGroup
        .filter((row) => row.day >= addDays(entry.day, -7) && row.day < entry.day && row.velocity != null)
        .map((row) => row.velocity as number);
      const baselineVelocity = mean(previousVelocities);
      const row: MetricDailyRollup = {
        subjectType: observation.subjectType,
        subjectId: observation.subjectId,
        trackId: observation.trackId ?? null,
        metric: observation.metric,
        day: entry.day,
        value: observation.valueNum,
        delta1d: oneDay.value,
        delta7d: sevenDay.value,
        velocity,
        accel: velocity != null && baselineVelocity != null ? velocity - baselineVelocity : null,
        obsCount: entry.obsCount,
        isImputed: regressionPrevious != null,
        lastObservedAt: observation.observedAt,
      };
      rowsForGroup.push(row);
      if (regressionPrevious != null && observation.valueNum != null) {
        anomalies.push({
          kind: "COUNTER_REGRESSION",
          subjectType: observation.subjectType,
          subjectId: observation.subjectId,
          metric: observation.metric,
          day: entry.day,
          previousValue: regressionPrevious,
          currentValue: observation.valueNum,
        });
      }
    }

    rows.push(...rowsForGroup);
  }

  return {
    rows: rows.sort((left, right) => groupKey(left).localeCompare(groupKey(right)) || left.day.getTime() - right.day.getTime()),
    anomalies,
  };
}
