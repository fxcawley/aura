CREATE SCHEMA IF NOT EXISTS "public";

CREATE TYPE "UniverseState" AS ENUM ('CANDIDATE', 'MONITORED', 'SUPPRESSED');
CREATE TYPE "Platform" AS ENUM ('SPOTIFY', 'TIKTOK', 'INSTAGRAM', 'YOUTUBE', 'MUSICBRAINZ');
CREATE TYPE "IdentityMethod" AS ENUM ('EXACT_ID', 'LINK_IN_BIO', 'NAME_MATCH', 'MANUAL');
CREATE TYPE "SuppressionReason" AS ENUM ('ALREADY_SIGNED', 'OUTREACH_SENT', 'IN_CONVERSATION', 'PASSED', 'SNOOZED', 'NOT_AN_ARTIST', 'AI_GENERATED', 'DUPLICATE');
CREATE TYPE "ObservationSubjectType" AS ENUM ('ARTIST', 'TRACK', 'SOCIAL_ACCOUNT', 'SOUND', 'POST');
CREATE TYPE "MetricValueKind" AS ENUM ('COUNTER', 'GAUGE');
CREATE TYPE "SocialAccountKind" AS ENUM ('ARTIST', 'AR', 'INFLUENCER', 'ARCHIVE', 'LABEL', 'MANAGER', 'PRESS', 'FAN', 'UNKNOWN');
CREATE TYPE "TastemakerTier" AS ENUM ('T1_MAJOR_AR', 'T2_INDIE_AR', 'T3_MANAGER', 'T4_INFLUENCER', 'T5_ARCHIVE_PAGE', 'T6_PLAYLIST_CURATOR');
CREATE TYPE "SigningEvidenceKind" AS ENUM ('SPOTIFY_COPYRIGHT', 'SPOTIFY_LABEL', 'YOUTUBE_PROVIDED_BY', 'MUSICBRAINZ_LABEL', 'PRESS_MENTION', 'ROSTER_PAGE', 'MANUAL');
CREATE TYPE "SigningVerdict" AS ENUM ('MAJOR', 'INDIE_LABEL', 'SERVICES_DISTRIBUTOR', 'SELF_RELEASED', 'AMBIGUOUS');
CREATE TYPE "ContactChannel" AS ENUM ('EMAIL', 'PHONE', 'IG_DM', 'MANAGEMENT_EMAIL', 'BOOKING_EMAIL', 'FORM');
CREATE TYPE "ContactOwnerRole" AS ENUM ('ARTIST', 'MANAGER', 'BOOKING', 'LABEL', 'UNKNOWN');
CREATE TYPE "ContactSourceKind" AS ENUM ('IG_BIO', 'LINK_IN_BIO', 'WEBSITE', 'YOUTUBE_ABOUT', 'BANDCAMP', 'MANUAL');
CREATE TYPE "CollectorRunStatus" AS ENUM ('RUNNING', 'OK', 'PARTIAL', 'FAILED', 'BLOCKED');
CREATE TYPE "BlockSignal" AS ENUM ('CAPTCHA', 'LOGIN_WALL', 'HTTP_429', 'HTTP_403', 'EMPTY_PAYLOAD', 'SHAPE_CHANGED');
CREATE TYPE "CollectorAccountStatus" AS ENUM ('WARMING', 'HEALTHY', 'COOLDOWN', 'CHALLENGED', 'BANNED');
CREATE TYPE "CollectorAccountCapability" AS ENUM ('PUBLIC_ONLY', 'FOLLOW_TO_ACCESS');

CREATE TABLE "Artist" (
    "id" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "countryCode" TEXT,
    "primaryGenre" TEXT,
    "universeState" "UniverseState" NOT NULL DEFAULT 'CANDIDATE',
    "cohortId" TEXT,
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Artist_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ArtistIdentity" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "method" "IdentityMethod" NOT NULL,
    CONSTRAINT "ArtistIdentity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Suppression" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "reason" "SuppressionReason" NOT NULL,
    "note" TEXT,
    "createdBy" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Suppression_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Observation" (
    "id" BIGSERIAL NOT NULL,
    "subjectType" "ObservationSubjectType" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "metric" TEXT NOT NULL,
    "valueNum" BIGINT,
    "valueFloat" DOUBLE PRECISION,
    "valueKind" "MetricValueKind" NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "runId" TEXT NOT NULL,
    "rawKey" TEXT,
    CONSTRAINT "Observation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MetricDaily" (
    "id" BIGSERIAL NOT NULL,
    "subjectType" "ObservationSubjectType" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "value" BIGINT,
    "delta1d" BIGINT,
    "delta7d" BIGINT,
    "velocity" DOUBLE PRECISION,
    "accel" DOUBLE PRECISION,
    "obsCount" INTEGER NOT NULL DEFAULT 0,
    "isImputed" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "MetricDaily_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SocialAccount" (
    "id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "displayName" TEXT,
    "artistId" TEXT,
    "kind" "SocialAccountKind" NOT NULL DEFAULT 'UNKNOWN',
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "followerCt" BIGINT,
    "lastSeenAt" TIMESTAMP(3),
    CONSTRAINT "SocialAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Tastemaker" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "tier" "TastemakerTier" NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,
    "employer" TEXT,
    "sourceNote" TEXT NOT NULL,
    "verifiedBy" TEXT NOT NULL,
    CONSTRAINT "Tastemaker_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FollowEdge" (
    "id" BIGSERIAL NOT NULL,
    "followerId" TEXT NOT NULL,
    "followeeId" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "lostAt" TIMESTAMP(3),
    "discoveredBy" TEXT NOT NULL,
    CONSTRAINT "FollowEdge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Sound" (
    "id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT,
    "artistId" TEXT,
    "isOriginal" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "Sound_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SoundUsage" (
    "id" BIGSERIAL NOT NULL,
    "soundId" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "postExtId" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3),
    "playCount" BIGINT,
    "observedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SoundUsage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SigningEvidence" (
    "id" BIGSERIAL NOT NULL,
    "artistId" TEXT NOT NULL,
    "kind" "SigningEvidenceKind" NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "subjectRef" TEXT,
    "rawText" TEXT NOT NULL,
    "extractedOrg" TEXT,
    "verdict" "SigningVerdict" NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "ruleVersion" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SigningEvidence_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ContactCandidate" (
    "id" TEXT NOT NULL,
    "artistId" TEXT NOT NULL,
    "channel" "ContactChannel" NOT NULL,
    "value" TEXT NOT NULL,
    "ownerRole" "ContactOwnerRole",
    "sourceKind" "ContactSourceKind" NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "isValid" BOOLEAN,
    "observedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ContactCandidate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CandidateScore" (
    "id" BIGSERIAL NOT NULL,
    "artistId" TEXT NOT NULL,
    "scoreDate" TIMESTAMP(3) NOT NULL,
    "scoreVersion" TEXT NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,
    "components" JSONB NOT NULL,
    "gates" JSONB NOT NULL,
    "cohortId" TEXT NOT NULL,
    "cohortPct" DOUBLE PRECISION NOT NULL,
    "crossedAt" TIMESTAMP(3),
    "explanation" JSONB NOT NULL,
    CONSTRAINT "CandidateScore_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CollectorRun" (
    "id" TEXT NOT NULL,
    "collector" TEXT NOT NULL,
    "status" "CollectorRunStatus" NOT NULL,
    "accountId" TEXT,
    "proxyId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "itemsOk" INTEGER NOT NULL DEFAULT 0,
    "itemsFail" INTEGER NOT NULL DEFAULT 0,
    "blockSignal" "BlockSignal",
    "error" TEXT,
    CONSTRAINT "CollectorRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CollectorAccount" (
    "id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "handle" TEXT NOT NULL,
    "credentialRef" TEXT NOT NULL,
    "status" "CollectorAccountStatus" NOT NULL DEFAULT 'WARMING',
    "proxyId" TEXT,
    "capability" "CollectorAccountCapability" NOT NULL DEFAULT 'PUBLIC_ONLY',
    "dailyBudget" INTEGER NOT NULL DEFAULT 300,
    "usedToday" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "cooldownTill" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CollectorAccount_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Artist_universeState_cohortId_idx" ON "Artist"("universeState", "cohortId");
CREATE INDEX "ArtistIdentity_artistId_idx" ON "ArtistIdentity"("artistId");
CREATE UNIQUE INDEX "ArtistIdentity_platform_externalId_key" ON "ArtistIdentity"("platform", "externalId");
CREATE INDEX "Suppression_artistId_expiresAt_idx" ON "Suppression"("artistId", "expiresAt");
CREATE INDEX "Observation_subjectType_subjectId_metric_observedAt_idx" ON "Observation"("subjectType", "subjectId", "metric", "observedAt");
CREATE INDEX "Observation_runId_idx" ON "Observation"("runId");
CREATE INDEX "MetricDaily_metric_day_idx" ON "MetricDaily"("metric", "day");
CREATE UNIQUE INDEX "MetricDaily_subjectType_subjectId_metric_day_key" ON "MetricDaily"("subjectType", "subjectId", "metric", "day");
CREATE INDEX "SocialAccount_kind_idx" ON "SocialAccount"("kind");
CREATE UNIQUE INDEX "SocialAccount_platform_externalId_key" ON "SocialAccount"("platform", "externalId");
CREATE UNIQUE INDEX "Tastemaker_accountId_key" ON "Tastemaker"("accountId");
CREATE INDEX "FollowEdge_followeeId_firstSeenAt_idx" ON "FollowEdge"("followeeId", "firstSeenAt");
CREATE INDEX "FollowEdge_followerId_lastSeenAt_idx" ON "FollowEdge"("followerId", "lastSeenAt");
CREATE UNIQUE INDEX "FollowEdge_followerId_followeeId_key" ON "FollowEdge"("followerId", "followeeId");
CREATE UNIQUE INDEX "Sound_platform_externalId_key" ON "Sound"("platform", "externalId");
CREATE INDEX "SoundUsage_soundId_observedAt_idx" ON "SoundUsage"("soundId", "observedAt");
CREATE UNIQUE INDEX "SoundUsage_soundId_postExtId_key" ON "SoundUsage"("soundId", "postExtId");
CREATE INDEX "SigningEvidence_artistId_kind_idx" ON "SigningEvidence"("artistId", "kind");
CREATE UNIQUE INDEX "ContactCandidate_artistId_channel_value_key" ON "ContactCandidate"("artistId", "channel", "value");
CREATE INDEX "CandidateScore_scoreDate_total_idx" ON "CandidateScore"("scoreDate", "total");
CREATE UNIQUE INDEX "CandidateScore_artistId_scoreDate_key" ON "CandidateScore"("artistId", "scoreDate");
CREATE INDEX "CollectorRun_collector_startedAt_idx" ON "CollectorRun"("collector", "startedAt");
CREATE UNIQUE INDEX "CollectorAccount_platform_handle_key" ON "CollectorAccount"("platform", "handle");

ALTER TABLE "ArtistIdentity" ADD CONSTRAINT "ArtistIdentity_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Suppression" ADD CONSTRAINT "Suppression_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Observation" ADD CONSTRAINT "Observation_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CollectorRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SocialAccount" ADD CONSTRAINT "SocialAccount_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Tastemaker" ADD CONSTRAINT "Tastemaker_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "SocialAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SigningEvidence" ADD CONSTRAINT "SigningEvidence_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContactCandidate" ADD CONSTRAINT "ContactCandidate_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CandidateScore" ADD CONSTRAINT "CandidateScore_artistId_fkey" FOREIGN KEY ("artistId") REFERENCES "Artist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE VIEW "v_eligible_artist" AS
SELECT artist.*
FROM "Artist" AS artist
WHERE NOT EXISTS (
  SELECT 1
  FROM "Suppression" AS suppression
  WHERE suppression."artistId" = artist."id"
    AND (suppression."expiresAt" IS NULL OR suppression."expiresAt" > CURRENT_TIMESTAMP)
);
