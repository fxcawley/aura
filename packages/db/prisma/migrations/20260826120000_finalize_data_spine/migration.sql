CREATE TABLE "Track" (
    "id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT,
    "albumExternalId" TEXT,
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Track_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TrackArtist" (
    "trackId" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "TrackArtist_pkey" PRIMARY KEY ("trackId", "artistId")
);

CREATE UNIQUE INDEX "Track_platform_externalId_key" ON "Track"("platform", "externalId");
CREATE INDEX "TrackArtist_artistId_idx" ON "TrackArtist"("artistId");

ALTER TABLE "Observation" ADD COLUMN "trackId" TEXT;
ALTER TABLE "MetricDaily" ADD COLUMN "trackId" TEXT;
ALTER TABLE "MetricDaily" ADD COLUMN "valueFloat" DOUBLE PRECISION;
ALTER TABLE "MetricDaily" ADD COLUMN "lastObservedAt" TIMESTAMP(3);

INSERT INTO "Track" ("id", "platform", "externalId", "discoveredAt")
SELECT 'backfill_' || md5("platform"::text || ':' || "subjectId"), "platform", "subjectId", MIN("observedAt")
FROM "Observation"
WHERE "subjectType" = 'TRACK'
GROUP BY "platform", "subjectId"
ON CONFLICT ("platform", "externalId") DO NOTHING;

INSERT INTO "Track" ("id", "platform", "externalId")
SELECT 'backfill_' || md5('SPOTIFY:' || "subjectId"), 'SPOTIFY', "subjectId"
FROM "MetricDaily"
WHERE "subjectType" = 'TRACK'
ON CONFLICT ("platform", "externalId") DO NOTHING;

UPDATE "Observation" AS observation
SET "trackId" = track."id"
FROM "Track" AS track
WHERE observation."subjectType" = 'TRACK'
  AND track."platform" = observation."platform"
  AND track."externalId" = observation."subjectId";

UPDATE "MetricDaily" AS daily
SET "trackId" = track."id"
FROM "Track" AS track
WHERE daily."subjectType" = 'TRACK'
  AND track."platform" = 'SPOTIFY'
  AND track."externalId" = daily."subjectId";

DROP INDEX "CandidateScore_artistId_scoreDate_key";
CREATE UNIQUE INDEX "CandidateScore_artistId_scoreDate_scoreVersion_key"
ON "CandidateScore"("artistId", "scoreDate", "scoreVersion");

CREATE INDEX "Observation_trackId_metric_observedAt_idx" ON "Observation"("trackId", "metric", "observedAt");
CREATE INDEX "MetricDaily_trackId_metric_day_idx" ON "MetricDaily"("trackId", "metric", "day");

ALTER TABLE "TrackArtist" ADD CONSTRAINT "TrackArtist_trackId_fkey"
FOREIGN KEY ("trackId") REFERENCES "Track"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrackArtist" ADD CONSTRAINT "TrackArtist_artistId_fkey"
FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Observation" ADD CONSTRAINT "Observation_trackId_fkey"
FOREIGN KEY ("trackId") REFERENCES "Track"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MetricDaily" ADD CONSTRAINT "MetricDaily_trackId_fkey"
FOREIGN KEY ("trackId") REFERENCES "Track"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Observation" ADD CONSTRAINT "Observation_track_subject_fkey_required"
CHECK ("subjectType" <> 'TRACK' OR "trackId" IS NOT NULL);
ALTER TABLE "Observation" ADD CONSTRAINT "Observation_one_value_required"
CHECK (num_nonnulls("valueNum", "valueFloat") = 1);

CREATE FUNCTION prevent_observation_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Observation rows are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Observation_append_only"
BEFORE UPDATE OR DELETE ON "Observation"
FOR EACH ROW EXECUTE FUNCTION prevent_observation_mutation();
