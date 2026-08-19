import assert from "node:assert/strict";
import test from "node:test";
import { rollupMetricDays, type RollupObservation } from "@aura/core/rollup";

function observation(day: string, valueNum: bigint, hour = 0): RollupObservation {
  return {
    subjectType: "TRACK",
    subjectId: "track-1",
    metric: "spotify.track.playcount",
    valueNum,
    valueKind: "COUNTER",
    observedAt: new Date(`${day}T${String(hour).padStart(2, "0")}:00:00.000Z`),
  };
}

function observationAt(offset: number, valueNum: bigint, hour = 12): RollupObservation {
  return {
    subjectType: "TRACK",
    subjectId: "track-1",
    metric: "spotify.track.playcount",
    valueNum,
    valueKind: "COUNTER",
    observedAt: new Date(Date.UTC(2026, 0, 1 + offset, hour)),
  };
}

test("keeps counter deltas null when the previous day is missing", () => {
  const result = rollupMetricDays([
    observation("2026-01-01", 100n, 12),
    observation("2026-01-03", 130n, 12),
  ]);

  assert.equal(result.rows[1].delta1d, null);
  assert.equal(result.rows[1].velocity, null);
  assert.equal(result.rows[1].isImputed, false);
});

test("records counter regressions without emitting negative deltas", () => {
  const result = rollupMetricDays([
    observation("2026-01-01", 100n),
    observation("2026-01-02", 90n),
  ]);

  assert.equal(result.rows[1].delta1d, null);
  assert.equal(result.rows[1].isImputed, true);
  assert.deepEqual(result.anomalies, [{
    kind: "COUNTER_REGRESSION",
    subjectType: "TRACK",
    subjectId: "track-1",
    metric: "spotify.track.playcount",
    day: new Date("2026-01-02T00:00:00.000Z"),
    previousValue: 100n,
    currentValue: 90n,
  }]);
});

test("normalizes velocity by elapsed observation time", () => {
  const result = rollupMetricDays([
    observation("2026-01-01", 100n, 12),
    observation("2026-01-02", 160n, 18),
  ]);

  assert.equal(result.rows[1].delta1d, 60n);
  assert.equal(result.rows[1].velocity, 48);
});

test("uses the last observation within a UTC day", () => {
  const result = rollupMetricDays([
    observation("2026-01-01", 100n, 8),
    observation("2026-01-02", 120n, 8),
    observation("2026-01-02", 150n, 20),
  ]);

  assert.equal(result.rows[1].value, 150n);
  assert.equal(result.rows[1].obsCount, 2);
  assert.equal(result.rows[1].delta1d, 50n);
  assert.equal(result.rows[1].velocity, 100 / 3);
});

test("computes acceleration from trailing available velocities", () => {
  const result = rollupMetricDays([
    observation("2026-01-01", 100n),
    observation("2026-01-02", 110n),
    observation("2026-01-03", 130n),
    observation("2026-01-04", 170n),
  ]);

  assert.equal(result.rows[3].velocity, 40);
  assert.equal(result.rows[3].accel, 25);
});

test("rolls up a 21-day series with a gap, regression, and double scrape", () => {
  const series = Array.from({ length: 21 }, (_, offset) => {
    if (offset === 5) return [];
    return [observationAt(offset, BigInt(offset === 10 ? 1500 : 1000 + offset * 100))];
  }).flat();
  series.push(observationAt(13, 2250n, 4));

  const result = rollupMetricDays(series);
  const byDay = new Map(result.rows.map((row) => [row.day.toISOString().slice(0, 10), row]));

  assert.equal(result.rows.length, 20);
  assert.equal(byDay.get("2026-01-07")?.delta1d, null);
  assert.equal(byDay.get("2026-01-11")?.isImputed, true);
  assert.equal(byDay.get("2026-01-14")?.obsCount, 2);
  assert.equal(byDay.get("2026-01-14")?.value, 2300n);
  assert.equal(result.anomalies.length, 1);
});
