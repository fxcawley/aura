import { CollectorRunStatus, Platform, UniverseState, type PrismaClient } from "@aura/db";
import {
  collectSpotifyTrackPageObservation,
  type SpotifyTrackPageFetcher,
  type TrackPageCollectionResult,
} from "../spotify/trackPage";

export type TrackCollectionStore = Pick<PrismaClient, "artist" | "artistIdentity" | "track" | "trackArtist" | "collectorRun" | "observation">;
export type TrackPageCollector = (input: Parameters<typeof collectSpotifyTrackPageObservation>[0]) => Promise<TrackPageCollectionResult>;

export interface TrackRunResult {
  runId: string;
  trackId: string;
  status: "OK" | "FAILED";
  metric?: TrackPageCollectionResult["metric"];
  error?: string;
}

export interface TrackRunSummary {
  completed: number;
  failed: number;
  results: TrackRunResult[];
}

export async function collectableSpotifyTrackIds(db: Pick<PrismaClient, "track">): Promise<string[]> {
  const tracks = await db.track.findMany({
    where: {
      platform: Platform.SPOTIFY,
      artists: {
        some: {
          artist: {
            universeState: { in: [UniverseState.CANDIDATE, UniverseState.MONITORED] },
          },
        },
      },
    },
    select: { externalId: true },
    orderBy: { discoveredAt: "asc" },
  });
  return tracks.map((track) => track.externalId);
}

export async function runSpotifyTrackCollection({
  db,
  trackIds,
  collect = collectSpotifyTrackPageObservation,
  fetchTrackPage,
}: {
  db: TrackCollectionStore;
  trackIds: string[];
  collect?: TrackPageCollector;
  fetchTrackPage?: SpotifyTrackPageFetcher;
}): Promise<TrackRunSummary> {
  const results: TrackRunResult[] = [];
  for (const trackId of [...new Set(trackIds)]) {
    const run = await db.collectorRun.create({
      data: { collector: "spotify.trackPage", status: CollectorRunStatus.RUNNING },
    });
    try {
      const result = await collect({ db, runId: run.id, trackId, fetchTrackPage });
      await db.collectorRun.update({
        where: { id: run.id },
        data: { status: CollectorRunStatus.OK, finishedAt: new Date(), itemsOk: 1 },
      });
      results.push({ runId: run.id, trackId, status: "OK", metric: result.metric });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown track collection error.";
      await db.collectorRun.update({
        where: { id: run.id },
        data: { status: CollectorRunStatus.FAILED, finishedAt: new Date(), itemsFail: 1, error: message },
      });
      results.push({ runId: run.id, trackId, status: "FAILED", error: message });
    }
  }
  return {
    completed: results.filter((result) => result.status === "OK").length,
    failed: results.filter((result) => result.status === "FAILED").length,
    results,
  };
}
