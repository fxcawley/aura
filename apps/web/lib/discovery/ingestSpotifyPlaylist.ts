import { prisma } from "../prisma";
import { collectSpotifyPlaylist } from "./spotifyEmbed";

export interface SpotifyDiscoveryResult {
  sourceId: string;
  playlist: string;
  tracksSeen: number;
  candidatesNew: number;
  artistNames: string[];
}

export async function ingestSpotifyPlaylist(url: string): Promise<SpotifyDiscoveryResult> {
  const startedAt = new Date();
  const snapshot = await collectSpotifyPlaylist(url);
  const source = await prisma.discoverySource.upsert({
    where: { platform_url: { platform: "SPOTIFY", url: snapshot.url } },
    create: {
      platform: "SPOTIFY",
      sourceType: "PLAYLIST",
      name: snapshot.name,
      url: snapshot.url,
      externalId: snapshot.id,
    },
    update: { name: snapshot.name, externalId: snapshot.id, lastCheckedAt: startedAt },
  });
  const run = await prisma.collectionRun.create({
    data: { sourceId: source.id, status: "RUNNING", startedAt },
  });

  try {
    let candidatesNew = 0;
    const artistNames = new Set<string>();
    for (const track of snapshot.tracks) {
      for (const artistName of track.artistNames) {
        artistNames.add(artistName);
        const externalKey = `${track.id}:${artistName.toLocaleLowerCase()}`;
        const existing = await prisma.discoveryEvent.findUnique({
          where: { sourceId_externalKey: { sourceId: source.id, externalKey } },
          select: { id: true },
        });
        await prisma.discoveryEvent.upsert({
          where: { sourceId_externalKey: { sourceId: source.id, externalKey } },
          create: {
            sourceId: source.id,
            externalKey,
            title: track.name,
            artistName,
            evidenceUrl: track.url,
          },
          update: { lastSeenAt: new Date(), title: track.name, evidenceUrl: track.url },
        });
        if (!existing) candidatesNew++;
      }
    }

    const finishedAt = new Date();
    await prisma.$transaction([
      prisma.collectionRun.update({
        where: { id: run.id },
        data: {
          status: "SUCCEEDED",
          itemsSeen: snapshot.tracks.length,
          itemsNew: candidatesNew,
          finishedAt,
        },
      }),
      prisma.discoverySource.update({
        where: { id: source.id },
        data: { lastCheckedAt: finishedAt, lastSuccessAt: finishedAt, lastError: null },
      }),
    ]);
    return {
      sourceId: source.id,
      playlist: snapshot.name,
      tracksSeen: snapshot.tracks.length,
      candidatesNew,
      artistNames: [...artistNames].sort((a, b) => a.localeCompare(b)),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown collection error";
    await prisma.$transaction([
      prisma.collectionRun.update({
        where: { id: run.id },
        data: { status: "FAILED", error: message, finishedAt: new Date() },
      }),
      prisma.discoverySource.update({
        where: { id: source.id },
        data: { lastCheckedAt: new Date(), lastError: message },
      }),
    ]);
    throw error;
  }
}
