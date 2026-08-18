import { collectSpotifyTrackPage } from "../apps/web/lib/discovery/spotifyTrackPage";

const trackId = process.argv[2] ?? "0eAuGrXyGFYwur9ARUe7LJ";

collectSpotifyTrackPage(trackId)
  .then((track) => {
    console.log({
      ...track,
      cumulativeStreams: track.cumulativeStreams?.toString() ?? null,
    });
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
