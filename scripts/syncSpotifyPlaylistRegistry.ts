import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  fetchSpotifyPlaylistRegistry,
  type SpotifyPlaylistRegistryEntry,
} from "../apps/web/lib/discovery/spotifyPlaylistRegistry";

const DEFAULT_PLAYLIST_DOC = "https://docs.google.com/document/d/1EnzaxywZfcK8-uvaUhpg5uyWwEtvSnTK_PdALdOB5ic/edit";
const OUTPUT = resolve("data/playlists.yaml");

export function serializePlaylistRegistry(entries: SpotifyPlaylistRegistryEntry[]): string {
  const playlists = [...entries].sort((left, right) => left.id.localeCompare(right.id));
  return [
    "version: 1",
    "playlists:",
    ...playlists.flatMap((playlist) => [
      `  - id: ${JSON.stringify(playlist.id)}`,
      `    name: ${JSON.stringify(playlist.name)}`,
      `    url: ${JSON.stringify(playlist.url)}`,
    ]),
    "",
  ].join("\n");
}

function lineDiff(before: string, after: string): string {
  if (before === after) return "Playlist registry diff: empty";
  const previous = new Set(before.split("\n").filter(Boolean));
  const next = new Set(after.split("\n").filter(Boolean));
  const removed = [...previous].filter((line) => !next.has(line)).map((line) => `- ${line}`);
  const added = [...next].filter((line) => !previous.has(line)).map((line) => `+ ${line}`);
  return ["Playlist registry diff:", ...removed, ...added].join("\n");
}

async function existingRegistry(): Promise<string> {
  try {
    return await readFile(OUTPUT, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

export async function syncSpotifyPlaylistRegistry(documentUrl = DEFAULT_PLAYLIST_DOC, dryRun = false): Promise<boolean> {
  const entries = await fetchSpotifyPlaylistRegistry(documentUrl);
  if (!entries.length) throw new Error("The Google Doc did not contain any Spotify playlist links.");
  const next = serializePlaylistRegistry(entries);
  const current = await existingRegistry();
  console.log(lineDiff(current, next));
  if (current === next) return false;
  if (dryRun) return true;
  await mkdir(dirname(OUTPUT), { recursive: true });
  await writeFile(OUTPUT, next);
  return true;
}

async function main() {
  const args = process.argv.slice(2).filter((argument) => argument !== "--");
  const dryRun = args.includes("--dry-run");
  const documentUrl = args.find((argument) => !argument.startsWith("--")) ?? DEFAULT_PLAYLIST_DOC;
  const changed = await syncSpotifyPlaylistRegistry(documentUrl, dryRun);
  if (dryRun && changed) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
