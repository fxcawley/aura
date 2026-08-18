import { Buffer } from "node:buffer";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const fixturesDirectory = resolve("packages/core/test/fixtures");

type CaptureTarget = {
  kind: "track" | "embed";
  marker: string;
  filename: string;
  url: URL;
};

function captureTarget(input: string): CaptureTarget {
  const url = new URL(input);
  if (url.protocol !== "https:" || url.hostname !== "open.spotify.com" || url.search || url.hash || url.username || url.password) {
    throw new Error("Use a canonical public open.spotify.com track or embed playlist URL.");
  }
  const trackId = url.pathname.match(/^\/track\/([A-Za-z0-9]{22})$/)?.[1];
  if (trackId) {
    return {
      kind: "track",
      marker: '<script id="initialState" type="text/plain">',
      filename: `spotify-track-${trackId}.html`,
      url,
    };
  }
  const playlistId = url.pathname.match(/^\/embed\/playlist\/([A-Za-z0-9]{22})$/)?.[1];
  if (playlistId) {
    return {
      kind: "embed",
      marker: '<script id="__NEXT_DATA__" type="application/json">',
      filename: `spotify-embed-${playlistId}.html`,
      url,
    };
  }
  throw new Error("Use a canonical public Spotify track or embed playlist URL.");
}

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) => /accessToken|baggage|sentry/i.test(key) ? [] : [[key, redact(child)]])
  );
}

function parserStateFixture(html: string, target: CaptureTarget): string {
  const start = html.indexOf(target.marker);
  const end = html.indexOf("</script>", start);
  if (start < 0 || end < 0) throw new Error("Spotify response did not include the expected parser state.");
  const payload = html.slice(start + target.marker.length, end);
  try {
    const state = target.kind === "track"
      ? JSON.parse(Buffer.from(payload, "base64").toString("utf8"))
      : JSON.parse(payload);
    const serialized = JSON.stringify(redact(state));
    const sanitizedPayload = target.kind === "track"
      ? Buffer.from(serialized).toString("base64")
      : serialized;
    return `<html><body>${target.marker}${sanitizedPayload}</script></body></html>`;
  } catch {
    throw new Error("Spotify parser state was unreadable.");
  }
}

async function main() {
  const args = process.argv.slice(2).filter((argument) => argument !== "--");
  const force = args[0] === "--force";
  const [url, destination] = force ? args.slice(1) : args;
  if (!url || !destination) throw new Error("Usage: pnpm capture:spotify-fixture -- [--force] <url> <destination>");

  const target = captureTarget(url);
  const path = resolve(destination);
  const expectedPath = join(fixturesDirectory, target.filename);
  if (path !== expectedPath) throw new Error(`Fixture destination must be ${expectedPath}.`);
  if (existsSync(path) && !force) throw new Error(`Refusing to overwrite existing fixture ${path}.`);

  const response = await fetch(target.url, {
    headers: {
      "User-Agent": "Aura parser fixture capture",
      Accept: "text/html",
    },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Spotify returned HTTP ${response.status}.`);
  if (!response.headers.get("content-type")?.includes("text/html")) throw new Error("Spotify response was not HTML.");
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > 2_000_000) throw new Error("Spotify fixture exceeds the 2 MB limit.");

  const html = await response.text();
  if (html.length > 2_000_000) throw new Error("Spotify fixture exceeds the 2 MB limit.");
  const fixture = parserStateFixture(html, target);

  await mkdir(fixturesDirectory, { recursive: true });
  await writeFile(path, fixture);
  console.log(`Captured ${fixture.length} bytes to ${path}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
