import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ShapeChangedError } from "@aura/core/parsers/errors";
import {
  extractSpotifyPlaylistId,
  parseSpotifyPlaylistEmbed,
  SPOTIFY_EMBED_PARSER_VERSION,
} from "@aura/core/parsers/spotifyEmbed";

const fixture = readFileSync("packages/core/test/fixtures/spotify-embed-37i9dQZF1DXcBWIGoYBM5M.html", "utf8");

test("extracts playlist IDs from public and embed URLs", () => {
  assert.equal(
    extractSpotifyPlaylistId("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=test"),
    "37i9dQZF1DXcBWIGoYBM5M"
  );
  assert.equal(
    extractSpotifyPlaylistId("https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M"),
    "37i9dQZF1DXcBWIGoYBM5M"
  );
});

test("parses a captured Spotify embed fixture", () => {
  const result = parseSpotifyPlaylistEmbed(fixture);
  const collaboration = result.tracks.find((track) => track.id === "0kosUz0jePvjiz4ctmR6wL");

  assert.equal(SPOTIFY_EMBED_PARSER_VERSION, "1.0.0");
  assert.equal(result.id, "37i9dQZF1DXcBWIGoYBM5M");
  assert.ok(result.tracks.length > 0);
  assert.deepEqual(collaboration?.artistNames, ["Shakira", "Burna Boy"]);
});

test("reports typed shape changes for missing and unreadable playlist state", () => {
  assert.throws(() => parseSpotifyPlaylistEmbed("<html></html>"), ShapeChangedError);
  assert.throws(
    () => parseSpotifyPlaylistEmbed('<script id="__NEXT_DATA__" type="application/json">not-json</script>'),
    ShapeChangedError
  );
});
