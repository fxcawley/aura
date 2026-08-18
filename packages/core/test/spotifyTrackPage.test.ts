import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ShapeChangedError } from "@aura/core/parsers/errors";
import {
  findPlaycount,
  MAX_PLAYCOUNT_DEPTH,
  parseSpotifyTrackPage,
  SPOTIFY_TRACK_PAGE_PARSER_VERSION,
} from "@aura/core/parsers/spotifyTrackPage";

const trackId = "0kosUz0jePvjiz4ctmR6wL";
const fixture = readFileSync(`packages/core/test/fixtures/spotify-track-${trackId}.html`, "utf8");
const singleTrackId = "0eAuGrXyGFYwur9ARUe7LJ";
const singleFixture = readFileSync(`packages/core/test/fixtures/spotify-track-${singleTrackId}.html`, "utf8");

function stateFixture(id: string, entity: unknown): string {
  const state = { entities: { items: { [`spotify:track:${id}`]: entity } } };
  return `<script id="initialState" type="text/plain">${Buffer.from(JSON.stringify(state)).toString("base64")}</script>`;
}

test("parses all credited artists from a captured Spotify track fixture", () => {
  const result = parseSpotifyTrackPage(fixture, trackId);

  assert.equal(SPOTIFY_TRACK_PAGE_PARSER_VERSION, "1.0.0");
  assert.equal(result.trackName, "Dai Dai");
  assert.deepEqual(result.artists, [
    { id: "0EmeFodog0BfCgMzAIvKQp", name: "Shakira", isPrimary: true },
    { id: "3wcj11K77LjEY1PkEazffa", name: "Burna Boy", isPrimary: false },
  ]);
  assert.equal(result.artistId, "0EmeFodog0BfCgMzAIvKQp");
  assert.equal(result.artistName, "Shakira");
  assert.equal(result.albumId, "2eeufspLkAubwTJfOGSrI8");
  assert.equal(result.cumulativeStreams, 355703367n);
  assert.match(result.copyright ?? "", /Ace Entertainment/);
});

test("parses a captured single-artist track fixture", () => {
  const result = parseSpotifyTrackPage(singleFixture, singleTrackId);

  assert.deepEqual(result.artists, [
    { id: "7eKkW1zo5uzW8kUntiiBvz", name: "Malcolm Todd", isPrimary: true },
  ]);
  assert.equal(result.cumulativeStreams, 568448266n);
});

test("retains URI-only artist IDs and null missing playcounts", () => {
  const html = stateFixture("synthetic-track", {
    name: "Synthetic track",
    firstArtist: { items: [{ uri: "spotify:artist:urionlyartist" }] },
  });
  const result = parseSpotifyTrackPage(html, "synthetic-track");

  assert.deepEqual(result.artists, [
    { id: "urionlyartist", name: null, isPrimary: true },
  ]);
  assert.equal(result.cumulativeStreams, null);
});

test("finds a nested playcount without exceeding the depth limit", () => {
  let value: unknown = { uri: `spotify:track:${trackId}`, playcount: "42" };
  for (let depth = 0; depth < MAX_PLAYCOUNT_DEPTH; depth++) value = { child: value };

  assert.equal(findPlaycount(value, trackId), 42n);
});

test("does not traverse beyond the playcount depth limit", () => {
  let value: unknown = { uri: `spotify:track:${trackId}`, playcount: "42" };
  for (let depth = 0; depth <= MAX_PLAYCOUNT_DEPTH; depth++) value = { child: value };

  assert.equal(findPlaycount(value, trackId), null);
});

test("handles cyclic values and ignores invalid playcounts", () => {
  const value: Record<string, unknown> = { uri: `spotify:track:${trackId}`, playcount: "not-a-number" };
  value.self = value;

  assert.equal(findPlaycount(value, trackId), null);
});

test("reports typed shape changes for missing and unreadable track state", () => {
  assert.throws(() => parseSpotifyTrackPage("<html></html>", trackId), ShapeChangedError);
  assert.throws(() => parseSpotifyTrackPage(fixture, "missing-track-id"), ShapeChangedError);
  assert.throws(
    () => parseSpotifyTrackPage('<script id="initialState" type="text/plain">not-base64</script>', trackId),
    ShapeChangedError
  );
  assert.throws(
    () => parseSpotifyTrackPage(stateFixture("malformed-track", { name: "Malformed", firstArtist: { items: [null] } }), "malformed-track"),
    ShapeChangedError
  );
});
