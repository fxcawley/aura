import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseSpotifyPlaylistEmbed, SpotifyPlaylistSnapshot } from "../apps/web/lib/discovery/spotifyEmbed";
import { parseSpotifyTrackPage, SpotifyTrackPageData } from "../apps/web/lib/discovery/spotifyTrackPage";
import {
  googleDocHtmlExportUrl,
  parseSpotifyPlaylistRegistry,
  SpotifyPlaylistRegistryEntry,
} from "../apps/web/lib/discovery/spotifyPlaylistRegistry";

const PLAYLIST_DOC =
  "https://docs.google.com/document/d/1EnzaxywZfcK8-uvaUhpg5uyWwEtvSnTK_PdALdOB5ic/edit";
const EXCLUSION_DOC =
  "https://docs.google.com/document/d/1-jGlptMyIz82F9WhGsVgyjD_tNWPpCWVYw6TBmgd3Vw/edit";
const OUTPUT = resolve(
  process.argv[2] ?? "archive/research-2026-08/spotify-artist-classifications.csv"
);
const EVIDENCE_OUTPUT = OUTPUT.replace(/\.csv$/i, "-evidence.csv");
const CACHE = OUTPUT.replace(/\.csv$/i, "-cache.json");
const CONCURRENCY = Math.max(1, Number(process.env.SPOTIFY_RESEARCH_CONCURRENCY ?? 8));

type Status = "LIKELY_SIGNED" | "LIKELY_UNSIGNED" | "REVIEW";

interface Rules {
  hard: string[];
  soft: string[];
  keep: string[];
}

interface Evidence {
  artistName: string;
  status: Status;
  reason: string;
  matchedTerm: string;
  pcLine: string;
  playlistName: string;
  playlistUrl: string;
  trackName: string;
  trackUrl: string;
  isPrimaryArtist: boolean;
}

interface CacheData {
  playlists: Record<string, SpotifyPlaylistSnapshot>;
  tracks: Record<string, SerializedTrackPage | null>;
}

type SerializedTrackPage = Omit<SpotifyTrackPageData, "cumulativeStreams"> & {
  cumulativeStreams: string | null;
};

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/&#39;|&apos;|&lsquo;|&rsquo;/g, "'")
    .replace(/&ndash;/g, "–")
    .replace(/&mdash;/g, "—")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function plainText(html: string): string {
  return decodeHtml(html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
}

function listItems(segment: string): string[] {
  return [...segment.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
    .map((match) => plainText(match[1]))
    .filter(Boolean);
}

export function parseSigningRules(html: string): Rules {
  const hardStart = html.indexOf("Hard Exclusion Terms");
  const softStart = html.indexOf("Soft Review Terms");
  const keepStart = html.indexOf("Terms That Should Not Automatically Exclude");
  const logicStart = html.indexOf("Recommended Matching Logic");
  if ([hardStart, softStart, keepStart, logicStart].some((index) => index < 0)) {
    throw new Error("The exclusion document headings could not be parsed.");
  }
  return {
    hard: listItems(html.slice(hardStart, softStart)),
    soft: listItems(html.slice(softStart, keepStart)),
    keep: listItems(html.slice(keepStart, logicStart)),
  };
}

function normalized(value: string): string {
  return value.normalize("NFKD").replace(/[’‘]/g, "'").toLocaleLowerCase();
}

function containsTerm(value: string, term: string): boolean {
  const escaped = normalized(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(normalized(value));
}

function firstMatch(value: string, terms: string[]): string {
  return [...terms]
    .sort((a, b) => b.length - a.length)
    .find((term) => containsTerm(value, term)) ?? "";
}

export function classifyPcLine(
  pcLine: string | null,
  artistName: string,
  isPrimaryArtist: boolean,
  rules: Rules,
): Pick<Evidence, "status" | "reason" | "matchedTerm"> {
  if (!isPrimaryArtist) {
    return {
      status: "REVIEW",
      reason: "Featured/collaborating artist; this track's P/C line may describe the primary artist.",
      matchedTerm: "",
    };
  }
  if (!pcLine) return { status: "REVIEW", reason: "Spotify page did not expose a P/C line.", matchedTerm: "" };
  const hard = firstMatch(pcLine, rules.hard);
  if (hard) return { status: "LIKELY_SIGNED", reason: `Known label/imprint match: ${hard}.`, matchedTerm: hard };
  const soft = firstMatch(pcLine, rules.soft);
  if (soft) return { status: "REVIEW", reason: `Distributor/service match: ${soft}.`, matchedTerm: soft };
  if (
    /\b(?:under\s+exclusive\s+licen[cs]e\s+to|licen[cs]ed\s+to|an?\s+(?:imprint|division)\s+of|distributed\s+by|marketed\s+by|powered\s+by|administered\s+by|via)\b/i.test(pcLine)
  ) {
    return {
      status: "REVIEW",
      reason: "Licensing/distribution language names an unrecognized company; needs label research.",
      matchedTerm: "",
    };
  }
  const keep = firstMatch(pcLine, rules.keep);
  const artistOwned = containsTerm(pcLine, artistName);
  if (keep || artistOwned) {
    const match = keep || artistName;
    return {
      status: "LIKELY_UNSIGNED",
      reason: keep ? `Self-release/artist-services language: ${keep}.` : "P/C owner matches the artist name.",
      matchedTerm: match,
    };
  }
  return { status: "REVIEW", reason: "Unrecognized copyright owner; needs label research.", matchedTerm: "" };
}

async function fetchText(url: string, attempts = 5): Promise<string> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "AuRa/0.1 (+local A&R research tool)", Accept: "text/html" },
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok) return await response.text();
      if (response.status !== 429 && response.status < 500) {
        throw new Error(`${url} returned HTTP ${response.status}`);
      }
      const retryAfter = Number(response.headers.get("retry-after") ?? 0);
      const throttleDelay = response.status === 429 ? 30_000 : attempt * 1500;
      await new Promise((resolveDelay) =>
        setTimeout(resolveDelay, Math.max(retryAfter * 1000, throttleDelay)),
      );
    } catch (error) {
      lastError = error;
      await new Promise((resolveDelay) => setTimeout(resolveDelay, attempt * 1000));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Failed to fetch ${url}`);
}

async function pool<T, R>(items: T[], concurrency: number, worker: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function run() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  return results;
}

async function loadCache(): Promise<CacheData> {
  try {
    return JSON.parse(await readFile(CACHE, "utf8")) as CacheData;
  } catch {
    return { playlists: {}, tracks: {} };
  }
}

async function saveCache(cache: CacheData): Promise<void> {
  await mkdir(dirname(CACHE), { recursive: true });
  await writeFile(CACHE, JSON.stringify(cache));
}

function serializeTrack(track: SpotifyTrackPageData): SerializedTrackPage {
  return { ...track, cumulativeStreams: track.cumulativeStreams?.toString() ?? null };
}

function deserializeTrack(track: SerializedTrackPage): SpotifyTrackPageData {
  return { ...track, cumulativeStreams: track.cumulativeStreams ? BigInt(track.cumulativeStreams) : null };
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  return `${headers.join(",")}\n${rows.map((row) => headers.map((key) => csvCell(row[key])).join(",")).join("\n")}\n`;
}

function statusRank(status: Status): number {
  return status === "LIKELY_SIGNED" ? 3 : status === "REVIEW" ? 2 : 1;
}

async function main() {
  await mkdir(dirname(OUTPUT), { recursive: true });
  const [playlistDoc, exclusionDoc] = await Promise.all([
    fetchText(googleDocHtmlExportUrl(PLAYLIST_DOC)),
    fetchText(googleDocHtmlExportUrl(EXCLUSION_DOC)),
  ]);
  const registry = parseSpotifyPlaylistRegistry(playlistDoc);
  const rules = parseSigningRules(exclusionDoc);
  const cache = await loadCache();
  console.log(`Registry: ${registry.length} playlists. Rules: ${rules.hard.length} hard, ${rules.soft.length} soft.`);

  let playlistDone = 0;
  const playlists = await pool<SpotifyPlaylistRegistryEntry, SpotifyPlaylistSnapshot | null>(
    registry,
    Math.min(CONCURRENCY, 6),
    async (entry) => {
      if (cache.playlists[entry.id]) return cache.playlists[entry.id];
      try {
        const snapshot = parseSpotifyPlaylistEmbed(
          await fetchText(`https://open.spotify.com/embed/playlist/${entry.id}`),
        );
        cache.playlists[entry.id] = snapshot;
        if (++playlistDone % 10 === 0) {
          console.log(`Fetched ${playlistDone} new playlists...`);
          await saveCache(cache);
        }
        return snapshot;
      } catch (error) {
        console.error(`Playlist failed: ${entry.name}: ${error instanceof Error ? error.message : error}`);
        return null;
      }
    },
  );
  await saveCache(cache);

  const representativeTrackByArtist = new Map<string, string>();
  const allTrackIds = new Set<string>();
  for (const playlist of playlists) {
    for (const track of playlist?.tracks ?? []) {
      allTrackIds.add(track.id);
      const primaryArtist = track.artistNames[0];
      if (primaryArtist && !representativeTrackByArtist.has(normalized(primaryArtist))) {
        representativeTrackByArtist.set(normalized(primaryArtist), track.id);
      }
    }
  }
  const trackIds = [...new Set(representativeTrackByArtist.values())];
  console.log(
    `Playlist contents: ${allTrackIds.size} unique tracks; researching one representative P/C line for each of ${trackIds.length} primary artists.`,
  );
  let trackDone = 0;
  await pool(trackIds, CONCURRENCY, async (trackId) => {
    // A null cache value records a prior transient failure and must be retried.
    if (cache.tracks[trackId]) return;
    try {
      cache.tracks[trackId] = serializeTrack(
        parseSpotifyTrackPage(await fetchText(`https://open.spotify.com/track/${trackId}`), trackId),
      );
    } catch (error) {
      cache.tracks[trackId] = null;
      console.error(`Track failed: ${trackId}: ${error instanceof Error ? error.message : error}`);
    }
    if (++trackDone % 50 === 0) {
      console.log(`Researched ${trackDone} new tracks...`);
      await saveCache(cache);
    }
  });
  await saveCache(cache);

  const evidence: Evidence[] = [];
  for (const playlist of playlists) {
    if (!playlist) continue;
    for (const track of playlist.tracks) {
      const representativeTrackId = representativeTrackByArtist.get(normalized(track.artistNames[0] ?? ""));
      const stored = representativeTrackId ? cache.tracks[representativeTrackId] : null;
      const detail = stored ? deserializeTrack(stored) : null;
      for (const [artistIndex, artistName] of track.artistNames.entries()) {
        const classification = classifyPcLine(detail?.copyright ?? null, artistName, artistIndex === 0, rules);
        evidence.push({
          artistName,
          ...classification,
          pcLine: detail?.copyright ?? "",
          playlistName: playlist.name,
          playlistUrl: playlist.url,
          trackName: track.name,
          trackUrl: track.url,
          isPrimaryArtist: artistIndex === 0,
        });
      }
    }
  }

  const grouped = new Map<string, Evidence[]>();
  for (const item of evidence) {
    const key = normalized(item.artistName);
    grouped.set(key, [...(grouped.get(key) ?? []), item]);
  }
  const artistRows = [...grouped.values()].map((items) => {
    const strongest = [...items].sort((a, b) => statusRank(b.status) - statusRank(a.status))[0];
    return {
      artist_name: strongest.artistName,
      status: strongest.status,
      reason: strongest.reason,
      matched_term: strongest.matchedTerm,
      pc_lines: [...new Set(items.map((item) => item.pcLine).filter(Boolean))].join(" | "),
      playlists: [...new Set(items.map((item) => item.playlistName))].join(" | "),
      tracks: [...new Set(items.map((item) => item.trackName))].join(" | "),
      evidence_count: items.length,
    };
  }).sort((a, b) => a.status.localeCompare(b.status) || a.artist_name.localeCompare(b.artist_name));

  const evidenceRows = evidence.map((item) => ({
    artist_name: item.artistName,
    status: item.status,
    reason: item.reason,
    matched_term: item.matchedTerm,
    pc_line: item.pcLine,
    is_primary_artist: item.isPrimaryArtist,
    playlist_name: item.playlistName,
    playlist_url: item.playlistUrl,
    track_name: item.trackName,
    track_url: item.trackUrl,
  }));
  await Promise.all([
    writeFile(OUTPUT, csv(artistRows)),
    writeFile(EVIDENCE_OUTPUT, csv(evidenceRows)),
  ]);

  const counts = artistRows.reduce<Record<string, number>>((result, row) => {
    result[row.status] = (result[row.status] ?? 0) + 1;
    return result;
  }, {});
  console.log(`Done: ${artistRows.length} artists. ${JSON.stringify(counts)}`);
  console.log(OUTPUT);
  console.log(EVIDENCE_OUTPUT);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exit(1);
  });
}
