import { priorityArtists, type PriorityArtist } from './priority-demo';

export type VelocityMetric = {
  daily: number[];
  previousDaily: number[];
  average: number;
  change: number;
};
export type DemoTrack = { title: string; streams: VelocityMetric };
export type ArtistMetrics = {
  scoreHistory: number[];
  scoreChange: number;
  followers: VelocityMetric;
  likes: VelocityMetric;
  catalog: VelocityMetric;
  instagram: VelocityMetric;
  tracks: DemoTrack[];
};
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Both periods contain exactly seven days. Percentages compare their daily means. */
export function velocity(daily: number[], previousDaily: number[]): VelocityMetric {
  const average = mean(daily);
  const previous = mean(previousDaily);
  return { daily, previousDaily, average, change: ((average - previous) / previous) * 100 };
}

function demoWeek(average: number, seed: number, rising: boolean): number[] {
  const shape = Array.from({ length: 7 }, (_, i) => 1 + (i - 3) * (rising ? .055 : -.035) + Math.sin(i * 1.8 + seed) * .09);
  const scale = mean(shape);
  return shape.map(value => Math.round(average * value / scale));
}
function demoVelocity(average: number, change: number, seed: number) {
  return velocity(demoWeek(average, seed, change >= 0), demoWeek(average / (1 + change / 100), seed + 2, change >= 0));
}

const additionalTitles = ['Falling into place', 'Something real', 'On the other side', 'Open windows', 'All at once', 'The way back', 'First light'];
const shares = [.28, .19, .14, .10, .08, .065, .05, .04, .03, .025];

/** Fictional presentation data only; never used by the scoring or ingestion pipeline. */
export function demoMetrics(artist: PriorityArtist): ArtistMetrics {
  const index = priorityArtists.findIndex(a => a.id === artist.id);
  const followers = demoVelocity(Math.round(artist.tiktok * .013), artist.growth * .9, index);
  const likes = demoVelocity(Math.round(artist.tiktok * .21), artist.growth * 1.35 - 8, index + 4);
  const instagram = demoVelocity(Math.round(artist.instagram * .009), artist.growth * .6 - 3, index + 7);
  const tracks = [...artist.tracks, ...additionalTitles].map((title, i) => ({
    title,
    streams: demoVelocity(Math.round(artist.streams * shares[i]), artist.growth * (1.2 - i * .08), index + i),
  }));
  // The displayed catalog is the sum of these same ten tracks, for both weeks.
  const catalog = velocity(
    Array.from({ length: 7 }, (_, day) => tracks.reduce((sum, track) => sum + track.streams.daily[day], 0)),
    Array.from({ length: 7 }, (_, day) => tracks.reduce((sum, track) => sum + track.streams.previousDaily[day], 0)),
  );
  const scoreHistory = Array.from({ length: 30 }, (_, i) => {
    const baseline = artist.score - artist.scoreChange * ((29 - i) / 7);
    const wobble = Math.sin(i * 1.35 + index) * Math.sin(Math.PI * i / 29) * Math.sin(Math.PI * (i - 22) / 7) * 2;
    return Math.round(Math.max(0, Math.min(100, baseline + wobble)));
  });
  return { scoreHistory, scoreChange: scoreHistory[29] - scoreHistory[22], followers, likes, catalog, instagram, tracks };
}
export const artistMetrics = Object.fromEntries(priorityArtists.map(artist => [artist.id, demoMetrics(artist)]));
