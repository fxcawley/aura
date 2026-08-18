import assert from "node:assert/strict";
import test from "node:test";
import {
  googleDocHtmlExportUrl,
  parseSpotifyPlaylistRegistry,
} from "../apps/web/lib/discovery/spotifyPlaylistRegistry";

test("converts a shared Google Doc URL to its HTML export URL", () => {
  assert.equal(
    googleDocHtmlExportUrl("https://docs.google.com/document/d/doc_123-ABC/edit?usp=sharing"),
    "https://docs.google.com/document/d/doc_123-ABC/export?format=html",
  );
});

test("extracts, names, canonicalizes, and deduplicates Spotify playlists", () => {
  const html = `
    <a href="https://open.spotify.com/playlist/playlist123?si=abc">Fresh &amp; New</a>
    <a href="https://open.spotify.com/playlist/playlist123?si=other">Renamed Playlist</a>
    <a href='https://open.spotify.com/playlist/playlist456'>Second <b>List</b></a>
    <a href="https://example.com">Ignore me</a>
  `;
  assert.deepEqual(parseSpotifyPlaylistRegistry(html), [
    {
      id: "playlist123",
      name: "Renamed Playlist",
      url: "https://open.spotify.com/playlist/playlist123",
    },
    {
      id: "playlist456",
      name: "Second List",
      url: "https://open.spotify.com/playlist/playlist456",
    },
  ]);
});
