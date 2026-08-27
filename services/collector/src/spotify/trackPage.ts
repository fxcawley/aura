import {
  MetricValueKind,
  ObservationSubjectType,
  Platform,
  type PrismaClient,
} from "@aura/db";
import { persistSpotifyTrack } from "@aura/db/spotifyTrack";
import { parseSpotifyTrackPage, type SpotifyTrackPageData } from "@aura/core/parsers/spotifyTrackPage";

export interface SpotifyTrackPageResponse {
  html: string;
  observedAt: Date;
}

export type SpotifyTrackPageFetcher = (trackId: string) => Promise<SpotifyTrackPageResponse>;

export interface TrackPageCollectionInput {
  db: Pick<PrismaClient, "artist" | "artistIdentity" | "track" | "trackArtist" | "observation">;
  runId: string;
  trackId: string;
  fetchTrackPage?: SpotifyTrackPageFetcher;
}

export interface TrackPageCollectionResult {
  track: SpotifyTrackPageData;
  metric: "spotify.track.playcount" | "spotify.track.playcount.unavailable";
}

export async function fetchSpotifyTrackPage(trackId: string): Promise<SpotifyTrackPageResponse> {
  if (!/^[A-Za-z0-9]{22}$/.test(trackId)) throw new Error("Invalid Spotify track ID.");
  const response = await fetch(`https://open.spotify.com/track/${trackId}`, {
    headers: {
      "User-Agent": "AuRa/0.1 (+collector)",
      Accept: "text/html",
    },
    signal: AbortSignal.timeout(15_000),
  });
  const observedAt = new Date();
  if (!response.ok) throw new Error(`Spotify track page returned HTTP ${response.status}.`);
  return { html: await response.text(), observedAt };
}

export async function collectSpotifyTrackPageObservation({
  db,
  runId,
  trackId,
  fetchTrackPage = fetchSpotifyTrackPage,
}: TrackPageCollectionInput): Promise<TrackPageCollectionResult> {
  const response = await fetchTrackPage(trackId);
  const track = parseSpotifyTrackPage(response.html, trackId);
  const persisted = await persistSpotifyTrack(db, {
    id: track.trackId,
    title: track.trackName,
    albumId: track.albumId,
    artists: track.artists,
  });
  if (track.cumulativeStreams == null) {
    await db.observation.create({
      data: {
        subjectType: ObservationSubjectType.TRACK,
        subjectId: trackId,
        trackId: persisted.track.id,
        platform: Platform.SPOTIFY,
        metric: "spotify.track.playcount.unavailable",
        valueFloat: 1,
        valueKind: MetricValueKind.GAUGE,
        observedAt: response.observedAt,
        runId,
      },
    });
    return { track, metric: "spotify.track.playcount.unavailable" };
  }

  await db.observation.create({
    data: {
      subjectType: ObservationSubjectType.TRACK,
      subjectId: trackId,
      trackId: persisted.track.id,
      platform: Platform.SPOTIFY,
      metric: "spotify.track.playcount",
      valueNum: track.cumulativeStreams,
      valueKind: MetricValueKind.COUNTER,
      observedAt: response.observedAt,
      runId,
    },
  });
  return { track, metric: "spotify.track.playcount" };
}
