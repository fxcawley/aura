import { prisma } from "../prisma";

const SPOTIFY_PLAYLIST_URL =
  /https?:\/\/open\.spotify\.com\/playlist\/([A-Za-z0-9]+)(?:\?[^"'<\s]*)?/gi;

export interface SpotifyPlaylistRegistryEntry {
  id: string;
  name: string;
  url: string;
}

export interface SpotifyPlaylistRegistrySyncResult {
  found: number;
  created: number;
  updated: number;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function textFromAnchor(body: string): string {
  return decodeHtml(body.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
}

export function googleDocHtmlExportUrl(input: string): string {
  const id = input.match(/docs\.google\.com\/document\/d\/([A-Za-z0-9_-]+)/)?.[1];
  if (!id) throw new Error("Enter a valid Google Docs URL.");
  return `https://docs.google.com/document/d/${id}/export?format=html`;
}

export function parseSpotifyPlaylistRegistry(html: string): SpotifyPlaylistRegistryEntry[] {
  const entries = new Map<string, SpotifyPlaylistRegistryEntry>();
  const anchors = html.matchAll(/<a\b[^>]*href=(?:"([^"]+)"|'([^']+)')[^>]*>([\s\S]*?)<\/a>/gi);

  for (const anchor of anchors) {
    const href = decodeHtml(anchor[1] ?? anchor[2] ?? "");
    const match = [...href.matchAll(SPOTIFY_PLAYLIST_URL)][0];
    if (!match) continue;
    const id = match[1];
    const name = textFromAnchor(anchor[3]) || `Spotify playlist ${id}`;
    entries.set(id, { id, name, url: `https://open.spotify.com/playlist/${id}` });
  }

  return [...entries.values()];
}

export async function fetchSpotifyPlaylistRegistry(
  googleDocUrl: string,
): Promise<SpotifyPlaylistRegistryEntry[]> {
  const response = await fetch(googleDocHtmlExportUrl(googleDocUrl), {
    headers: {
      "User-Agent": "AuRa/0.1 (+local A&R research tool)",
      Accept: "text/html",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Google Doc export returned HTTP ${response.status}.`);
  return parseSpotifyPlaylistRegistry(await response.text());
}

export async function syncSpotifyPlaylistRegistry(
  googleDocUrl: string,
): Promise<SpotifyPlaylistRegistrySyncResult> {
  const entries = await fetchSpotifyPlaylistRegistry(googleDocUrl);
  if (!entries.length) throw new Error("The Google Doc did not contain any Spotify playlist links.");

  let created = 0;
  let updated = 0;
  for (const entry of entries) {
    const existing = await prisma.discoverySource.findUnique({
      where: { platform_url: { platform: "SPOTIFY", url: entry.url } },
      select: { id: true },
    });
    await prisma.discoverySource.upsert({
      where: { platform_url: { platform: "SPOTIFY", url: entry.url } },
      create: {
        platform: "SPOTIFY",
        sourceType: "PLAYLIST",
        name: entry.name,
        url: entry.url,
        externalId: entry.id,
      },
      update: { name: entry.name, externalId: entry.id, enabled: true },
    });
    if (existing) updated++;
    else created++;
  }

  return { found: entries.length, created, updated };
}
