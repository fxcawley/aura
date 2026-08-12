import assert from "node:assert/strict";
import test from "node:test";
import { parseCsv, selectQualifyingTracks } from "../scripts/researchSpotifyTrackStreams";

test("parses quoted CSV fields", () => {
  assert.deepEqual(parseCsv('artist_name,status,reason\n"Artist, The",REVIEW,"Unknown, check"\n'), [
    { artist_name: "Artist, The", status: "REVIEW", reason: "Unknown, check" },
  ]);
});

test("selects a track when any credited artist is unsigned or review", () => {
  const playlists = {
    p1: {
      id: "p1",
      name: "Playlist",
      owner: "Spotify",
      url: "https://open.spotify.com/playlist/p1",
      tracks: [
        { id: "t1", name: "Keep", artistNames: ["Signed", "Guest"], url: "https://open.spotify.com/track/t1" },
        { id: "t2", name: "Drop", artistNames: ["Signed"], url: "https://open.spotify.com/track/t2" },
      ],
    },
  };
  const statuses = new Map([["signed", "LIKELY_SIGNED"], ["guest", "REVIEW"]] as const);
  assert.deepEqual([...selectQualifyingTracks(playlists, statuses).keys()], ["t1"]);
});
