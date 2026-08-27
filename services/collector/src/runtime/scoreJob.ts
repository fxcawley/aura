import { startOfUtcDay } from "@aura/core/date";
import { UniverseState, type PrismaClient } from "@aura/db";

export const SPOTIFY_MOMENTUM_SCORE_VERSION = "spotify-momentum-v0";

interface ArtistMomentum {
  artistId: string;
  velocity: number;
  trackIds: Set<string>;
}

export async function persistSpotifyMomentumScores(
  db: Pick<PrismaClient, "artist" | "metricDaily" | "candidateScore">,
  scoreDate = startOfUtcDay()
): Promise<{ scored: number }> {
  const now = new Date();
  const eligibleArtists = await db.artist.findMany({
    where: {
      universeState: { in: [UniverseState.CANDIDATE, UniverseState.MONITORED] },
      suppressions: {
        none: {
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      },
    },
    select: { id: true },
  });
  const eligibleIds = eligibleArtists.map((artist) => artist.id);
  if (!eligibleIds.length) return { scored: 0 };

  const dailyMetrics = await db.metricDaily.findMany({
    where: {
      metric: "spotify.track.playcount",
      day: scoreDate,
      velocity: { not: null },
      track: {
        artists: {
          some: { isPrimary: true, artistId: { in: eligibleIds } },
        },
      },
    },
    select: {
      trackId: true,
      velocity: true,
      track: {
        select: {
          artists: {
            where: { isPrimary: true, artistId: { in: eligibleIds } },
            select: { artistId: true },
          },
        },
      },
    },
  });

  const byArtist = new Map<string, ArtistMomentum>();
  for (const metric of dailyMetrics) {
    if (metric.velocity == null || metric.trackId == null) continue;
    for (const credit of metric.track?.artists ?? []) {
      const current = byArtist.get(credit.artistId) ?? {
        artistId: credit.artistId,
        velocity: 0,
        trackIds: new Set<string>(),
      };
      current.velocity += metric.velocity;
      current.trackIds.add(metric.trackId);
      byArtist.set(credit.artistId, current);
    }
  }

  const population = [...byArtist.values()];
  for (const artist of population) {
    const percentile = population.filter((candidate) => candidate.velocity <= artist.velocity).length / population.length;
    const total = Math.round(percentile * 10_000) / 100;
    const explanation = [
      `${Math.round(artist.velocity).toLocaleString()} estimated daily Spotify streams across ${artist.trackIds.size} primary track${artist.trackIds.size === 1 ? "" : "s"}.`,
      `${Math.round(percentile * 100)}th percentile among artists with enough data today.`,
    ];
    await db.candidateScore.upsert({
      where: {
        artistId_scoreDate_scoreVersion: {
          artistId: artist.artistId,
          scoreDate,
          scoreVersion: SPOTIFY_MOMENTUM_SCORE_VERSION,
        },
      },
      create: {
        artistId: artist.artistId,
        scoreDate,
        scoreVersion: SPOTIFY_MOMENTUM_SCORE_VERSION,
        total,
        components: {
          spotifyMomentum: {
            velocity: artist.velocity,
            primaryTrackCount: artist.trackIds.size,
          },
        },
        gates: {},
        cohortId: "spotify-all",
        cohortPct: percentile,
        explanation,
      },
      update: {
        total,
        components: {
          spotifyMomentum: {
            velocity: artist.velocity,
            primaryTrackCount: artist.trackIds.size,
          },
        },
        cohortPct: percentile,
        explanation,
      },
    });
  }

  return { scored: population.length };
}
