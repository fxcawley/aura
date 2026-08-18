import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseSpotifyTrackPage, SpotifyTrackPageData } from "../apps/web/lib/discovery/spotifyTrackPage";
import type { SpotifyPlaylistSnapshot } from "../apps/web/lib/discovery/spotifyEmbed";

const CLASSIFICATIONS = resolve("archive/research-2026-08/spotify-artist-classifications.csv");
const CACHE = resolve("archive/research-2026-08/spotify-artist-classifications-cache.json");
const OUTPUT = resolve(process.argv[2] ?? "archive/research-2026-08/spotify-track-streams.csv");
const CONCURRENCY = Math.max(1, Number(process.env.SPOTIFY_STREAM_CONCURRENCY ?? 1));

type Status = "LIKELY_SIGNED" | "LIKELY_UNSIGNED" | "REVIEW";
type SerializedTrackPage = Omit<SpotifyTrackPageData, "cumulativeStreams"> & {
  cumulativeStreams: string | null;
};
interface CacheData {
  playlists: Record<string, SpotifyPlaylistSnapshot>;
  tracks: Record<string, SerializedTrackPage | null>;
}
interface TrackOccurrence {
  id: string;
  name: string;
  url: string;
  artistNames: string[];
  playlistName: string;
  playlistUrl: string;
}

export function parseCsv(input: string): Record<string, string>[] {
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      if (row.some(Boolean)) records.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell || row.length) {
    row.push(cell.replace(/\r$/, ""));
    records.push(row);
  }
  const [headers = [], ...data] = records;
  return data.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])));
}

function normalized(value: string): string {
  return value.normalize("NFKD").replace(/[’‘]/g, "'").toLocaleLowerCase();
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  return `${headers.join(",")}\n${rows.map((row) => headers.map((header) => csvCell(row[header])).join(",")).join("\n")}\n`;
}

async function fetchText(url: string, attempts = 8): Promise<string> {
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
      const waitMs = response.status === 429 ? 30_000 : attempt * 2_000;
      await new Promise((done) => setTimeout(done, waitMs));
    } catch (error) {
      lastError = error;
      await new Promise((done) => setTimeout(done, attempt * 1_000));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Failed to fetch ${url}`);
}

async function pool<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  async function run() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, run));
}

function serializeTrack(track: SpotifyTrackPageData): SerializedTrackPage {
  return { ...track, cumulativeStreams: track.cumulativeStreams?.toString() ?? null };
}

export function selectQualifyingTracks(
  playlists: Record<string, SpotifyPlaylistSnapshot>,
  artistStatuses: Map<string, Status>,
): Map<string, TrackOccurrence[]> {
  const selected = new Map<string, TrackOccurrence[]>();
  for (const playlist of Object.values(playlists)) {
    for (const track of playlist.tracks) {
      const qualifies = track.artistNames.some((name) => {
        const status = artistStatuses.get(normalized(name));
        return status === "LIKELY_UNSIGNED" || status === "REVIEW";
      });
      if (!qualifies) continue;
      const occurrence = {
        id: track.id,
        name: track.name,
        url: track.url,
        artistNames: track.artistNames,
        playlistName: playlist.name,
        playlistUrl: playlist.url,
      };
      selected.set(track.id, [...(selected.get(track.id) ?? []), occurrence]);
    }
  }
  return selected;
}

async function main() {
  const [classificationText, cacheText, cacheInfo] = await Promise.all([
    readFile(CLASSIFICATIONS, "utf8"),
    readFile(CACHE, "utf8"),
    stat(CACHE),
  ]);
  const cache = JSON.parse(cacheText) as CacheData;
  const artistStatuses = new Map<string, Status>();
  for (const row of parseCsv(classificationText)) {
    artistStatuses.set(normalized(row.artist_name), row.status as Status);
  }
  const selected = selectQualifyingTracks(cache.playlists, artistStatuses);
  const missing = [...selected.keys()].filter((trackId) => !cache.tracks[trackId]);
  console.log(`${selected.size} qualifying tracks; ${missing.length} need a Spotify page fetch.`);

  let completed = 0;
  await pool(missing, CONCURRENCY, async (trackId) => {
    try {
      cache.tracks[trackId] = serializeTrack(
        parseSpotifyTrackPage(await fetchText(`https://open.spotify.com/track/${trackId}`), trackId),
      );
    } catch (error) {
      cache.tracks[trackId] = null;
      console.error(`Track failed: ${trackId}: ${error instanceof Error ? error.message : error}`);
    }
    completed++;
    if (completed % 50 === 0) {
      console.log(`Fetched ${completed}/${missing.length} missing tracks...`);
      await writeFile(CACHE, JSON.stringify(cache));
    }
  });
  await writeFile(CACHE, JSON.stringify(cache));

  const observedAt = new Date().toISOString();
  const rows = [...selected.entries()].map(([trackId, occurrences]) => {
    const first = occurrences[0];
    const qualifyingArtists = [...new Set(first.artistNames.filter((name) => {
      const status = artistStatuses.get(normalized(name));
      return status === "LIKELY_UNSIGNED" || status === "REVIEW";
    }))];
    const detail = cache.tracks[trackId];
    const statuses = [...new Set(qualifyingArtists.map((name) => artistStatuses.get(normalized(name))))];
    const playlists = [...new Map(occurrences.map((item) => [item.playlistUrl, item])).values()];
    return {
      track_id: trackId,
      track_name: first.name,
      track_url: first.url,
      qualifying_artists: qualifyingArtists.join(" | "),
      artist_statuses: statuses.join(" | "),
      cumulative_streams: detail?.cumulativeStreams ?? "",
      stream_data_status: detail?.cumulativeStreams ? "AVAILABLE" : detail ? "NOT_EXPOSED" : "FETCH_FAILED",
      observed_at: observedAt,
      playlist_count: playlists.length,
      playlist_names: playlists.map((item) => item.playlistName).join(" | "),
      playlist_urls: playlists.map((item) => item.playlistUrl).join(" | "),
    };
  }).sort((a, b) => {
    const aStreams = BigInt(a.cumulative_streams || "-1");
    const bStreams = BigInt(b.cumulative_streams || "-1");
    return aStreams === bStreams ? a.track_name.localeCompare(b.track_name) : aStreams > bStreams ? -1 : 1;
  });

  await mkdir(dirname(OUTPUT), { recursive: true });
  await writeFile(OUTPUT, toCsv(rows));
  const counts = rows.reduce<Record<string, number>>((result, row) => {
    result[row.stream_data_status] = (result[row.stream_data_status] ?? 0) + 1;
    return result;
  }, {});
  console.log(`Done: ${rows.length} tracks. ${JSON.stringify(counts)}`);
  console.log(`Existing cached values were collected during the playlist crawl ending ${cacheInfo.mtime.toISOString()}.`);
  console.log(OUTPUT);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exit(1);
  });
}
