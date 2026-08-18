import assert from "node:assert/strict";
import test from "node:test";
import {
  extractSpotifyPlaylistId,
  parseSpotifyPlaylistEmbed,
} from "../apps/web/lib/discovery/spotifyEmbed";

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

test("parses tracks and collaborators from embed data", () => {
  const payload = {
    props: {
      pageProps: {
        state: {
          data: {
            entity: {
              id: "playlist1",
              name: "Test Playlist",
              subtitle: "Curator",
              trackList: [{
                uri: "spotify:track:track1",
                title: "Test Song",
                subtitle: "Artist One,\u00a0Artist Two",
              }],
            },
          },
        },
      },
    },
  };
  const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(payload)}</script>`;
  const result = parseSpotifyPlaylistEmbed(html);

  assert.equal(result.name, "Test Playlist");
  assert.deepEqual(result.tracks[0].artistNames, ["Artist One", "Artist Two"]);
});
