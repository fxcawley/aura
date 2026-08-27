import assert from "node:assert/strict";
import test from "node:test";
import { CollectorRunStatus, PrismaClient } from "@aura/db";
import {
  collectAndRecordSpotifyPlaylist,
  collectSpotifyPlaylist,
  fetchOfficialSpotifyPlaylist,
  SpotifyPlaylistApiError,
} from "../services/collector/src/spotify/playlist";

const prisma = new PrismaClient();
const playlistId = "37i9dQZF1DXcBWIGoYBM5M";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

test("paginates official Spotify playlist tracks and preserves artist IDs", async () => {
  const responses = [
    json({ access_token: "token" }),
    json({ id: playlistId, name: "Fixture Playlist", owner: { display_name: "Spotify" }, external_urls: { spotify: `https://open.spotify.com/playlist/${playlistId}` } }),
    json({
      items: [{ track: { id: "track-one", name: "Track One", artists: [{ id: "artist-one", name: "Artist One" }, { id: "artist-two", name: "Artist Two" }] } }],
      next: `${"https://api.spotify.com/v1"}/playlists/${playlistId}/tracks?limit=100&offset=100`,
    }),
    json({
      items: [{ track: { id: "track-two", name: "Track Two", artists: [{ id: "artist-three", name: "Artist Three" }] } }],
      next: null,
    }),
  ];
  const playlist = await fetchOfficialSpotifyPlaylist(
    playlistId,
    { clientId: "id", clientSecret: "secret" },
    async () => responses.shift() ?? new Response(null, { status: 500 })
  );

  assert.equal(playlist.collector, "spotify.playlistApi");
  assert.equal(playlist.tracks.length, 2);
  assert.deepEqual(playlist.tracks[0].artists, [
    { id: "artist-one", name: "Artist One", isPrimary: true },
    { id: "artist-two", name: "Artist Two", isPrimary: false },
  ]);
});

test("falls back to embed collection only for official 403 and 404 responses", async () => {
  const fallback = {
    id: playlistId,
    name: "Embed Playlist",
    owner: "Spotify",
    url: `https://open.spotify.com/playlist/${playlistId}`,
    tracks: [],
    collector: "spotify.playlistEmbed" as const,
  };
  const result = await collectSpotifyPlaylist(`https://open.spotify.com/playlist/${playlistId}`, {
    fetchOfficial: async () => { throw new SpotifyPlaylistApiError(403); },
    fetchEmbed: async () => fallback,
  });

  assert.equal(result.collector, "spotify.playlistEmbed");
  await assert.rejects(
    () => collectSpotifyPlaylist(`https://open.spotify.com/playlist/${playlistId}`, {
      fetchOfficial: async () => { throw new SpotifyPlaylistApiError(429); },
      fetchEmbed: async () => fallback,
    }),
    SpotifyPlaylistApiError
  );
});

test("records the selected playlist collection path in CollectorRun", async () => {
  const rollback = new Error("rollback test transaction");
  await assert.rejects(
    prisma.$transaction(async (tx) => {
      const playlist = await collectAndRecordSpotifyPlaylist(
        tx,
        `spotify:playlist:${playlistId}`,
        async () => ({
          id: playlistId,
          name: "Official Playlist",
          owner: "Spotify",
          url: `https://open.spotify.com/playlist/${playlistId}`,
          tracks: [{
            id: "persisted-track",
            name: "Persisted Track",
            artistNames: ["Persisted Artist"],
            artists: [{ id: "persisted-artist", name: "Persisted Artist", isPrimary: true }],
            url: "https://open.spotify.com/track/persisted-track",
          }],
          collector: "spotify.playlistApi",
        })
      );
      const run = await tx.collectorRun.findFirst({ orderBy: { startedAt: "desc" } });
      const track = await tx.track.findUnique({
        where: { platform_externalId: { platform: "SPOTIFY", externalId: "persisted-track" } },
        include: { artists: true },
      });

      assert.equal(playlist.collector, "spotify.playlistApi");
      assert.equal(run?.collector, "spotify.playlistApi");
      assert.equal(run?.status, CollectorRunStatus.OK);
      assert.equal(run?.itemsOk, 1);
      assert.equal(track?.title, "Persisted Track");
      assert.equal(track?.artists.length, 1);
      throw rollback;
    }),
    rollback
  );
});

test.after(async () => {
  await prisma.$disconnect();
});
