"use server";

import {
  ContactChannel,
  ContactSourceKind,
  IdentityMethod,
  Platform,
  SigningEvidenceKind,
  SigningVerdict,
  SuppressionReason,
  UniverseState,
} from "@aura/db";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { refreshArtistFromSpotify } from "@/lib/refreshSpotify";
import { isSpotifyConfigured } from "@/lib/spotify";

function value(formData: FormData, key: string): string | undefined {
  const entry = formData.get(key);
  return typeof entry === "string" && entry.trim() ? entry.trim() : undefined;
}

function enumValue<T extends Record<string, string>>(input: string, values: T, label: string): T[keyof T] {
  if (!Object.values(values).includes(input)) throw new Error(`Invalid ${label}`);
  return input as T[keyof T];
}

function normalizedName(displayName: string): string {
  return displayName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function createArtist(formData: FormData): Promise<string> {
  const displayName = value(formData, "displayName");
  if (!displayName) throw new Error("Artist name is required");
  const platform = value(formData, "identityPlatform");
  const externalId = value(formData, "externalId");
  if (Boolean(platform) !== Boolean(externalId)) throw new Error("Identity platform and external ID must be provided together");

  const artist = await prisma.artist.create({
    data: {
      displayName,
      normalizedName: normalizedName(displayName),
      countryCode: value(formData, "countryCode")?.toUpperCase() ?? null,
      primaryGenre: value(formData, "primaryGenre") ?? null,
      universeState: UniverseState.CANDIDATE,
      ...(platform && externalId
        ? {
            identities: {
              create: {
                platform: enumValue(platform, Platform, "identity platform"),
                externalId,
                method: IdentityMethod.MANUAL,
              },
            },
          }
        : {}),
    },
  });
  revalidatePath("/");
  revalidatePath("/artists");
  revalidatePath("/discovery");
  return artist.id;
}

export async function updateUniverseState(artistId: string, universeState: string) {
  await prisma.artist.update({
    where: { id: artistId },
    data: { universeState: enumValue(universeState, UniverseState, "universe state") },
  });
  revalidatePath("/");
  revalidatePath("/artists");
  revalidatePath(`/artists/${artistId}`);
}

export async function addIdentity(artistId: string, formData: FormData) {
  const platform = value(formData, "platform");
  const externalId = value(formData, "externalId");
  if (!platform || !externalId) throw new Error("Identity platform and external ID are required");
  await prisma.artistIdentity.create({
    data: {
      artistId,
      platform: enumValue(platform, Platform, "identity platform"),
      externalId,
      method: IdentityMethod.MANUAL,
    },
  });
  revalidatePath(`/artists/${artistId}`);
}

export async function addContactCandidate(artistId: string, formData: FormData) {
  const channel = value(formData, "channel");
  const contactValue = value(formData, "value");
  const sourceKind = value(formData, "sourceKind");
  const sourceUrl = value(formData, "sourceUrl");
  if (!channel || !contactValue || !sourceKind || !sourceUrl) throw new Error("Contact channel, value, source, and source URL are required");
  await prisma.contactCandidate.create({
    data: {
      artistId,
      channel: enumValue(channel, ContactChannel, "contact channel"),
      value: contactValue,
      sourceKind: enumValue(sourceKind, ContactSourceKind, "contact source"),
      sourceUrl,
      confidence: 1,
      observedAt: new Date(),
    },
  });
  revalidatePath(`/artists/${artistId}`);
}

export async function addSigningEvidence(artistId: string, formData: FormData) {
  const kind = value(formData, "kind");
  const verdict = value(formData, "verdict");
  const sourceUrl = value(formData, "sourceUrl");
  const rawText = value(formData, "rawText");
  if (!kind || !verdict || !sourceUrl || !rawText) throw new Error("Evidence kind, verdict, source URL, and raw text are required");
  await prisma.signingEvidence.create({
    data: {
      artistId,
      kind: enumValue(kind, SigningEvidenceKind, "evidence kind"),
      verdict: enumValue(verdict, SigningVerdict, "evidence verdict"),
      sourceUrl,
      rawText,
      confidence: 0.5,
      ruleVersion: "manual-v1",
      observedAt: new Date(),
    },
  });
  revalidatePath(`/artists/${artistId}`);
}

export async function suppressArtist(artistId: string, reason = SuppressionReason.PASSED) {
  await prisma.$transaction([
    prisma.suppression.create({
      data: { artistId, reason, createdBy: "web" },
    }),
    prisma.artist.update({
      where: { id: artistId },
      data: { universeState: UniverseState.SUPPRESSED },
    }),
  ]);
  revalidatePath("/");
  revalidatePath("/artists");
  revalidatePath(`/artists/${artistId}`);
}

export async function refreshSpotify(artistId: string): Promise<{ ok: boolean; message: string }> {
  if (!isSpotifyConfigured()) return { ok: false, message: "Spotify is not configured." };
  try {
    const result = await refreshArtistFromSpotify(artistId);
    revalidatePath(`/artists/${artistId}`);
    return result.ok
      ? { ok: true, message: result.followers == null ? "Spotify metadata refreshed." : `Spotify metadata refreshed (${result.followers.toLocaleString()} followers).` }
      : { ok: false, message: result.reason ?? "Spotify refresh failed." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Spotify refresh failed." };
  }
}
