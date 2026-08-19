import assert from "node:assert/strict";
import test from "node:test";
import { classifySigningEvidence } from "@aura/core/signing/classify";
import { deriveSigningVerdict } from "@aura/core/signing/verdict";
import type { SigningRules } from "@aura/core/signing/types";

const rules: SigningRules = {
  version: "test",
  hard: [
    { term: "Republic Records", tier: "MAJOR", note: "major" },
    { term: "Young", tier: "MAJOR", note: "generic" },
  ],
  soft: [{ term: "DistroKid", tier: "SERVICES_DISTRIBUTOR", note: "service" }],
  keep: [{ term: "self-released", tier: "SELF_RELEASED", note: "self" }],
  negative: [
    { term: "Management", tier: "NEGATIVE", note: "organization" },
    { term: "Records", tier: "NEGATIVE", note: "organization" },
  ],
};

test("requires word-boundary matches and rejects generic single-word rules", () => {
  assert.equal(classifySigningEvidence({ rawText: "℗ 2026 1000 Rabbits", artistName: "Rabbits", isPrimaryArtist: true, rules }).verdict, "SELF_RELEASED");
  assert.equal(classifySigningEvidence({ rawText: "℗ 2026 Republic Records", artistName: "Example", isPrimaryArtist: true, rules }).verdict, "MAJOR");
});

test("downgrades artist-name ownership with organization language", () => {
  assert.equal(
    classifySigningEvidence({ rawText: "℗ 2026 Example - Grand Musique Management", artistName: "Example", isPrimaryArtist: true, rules }).verdict,
    "AMBIGUOUS"
  );
  assert.equal(
    classifySigningEvidence({ rawText: "℗ 2026 Example", artistName: "Example", isPrimaryArtist: true, rules }).verdict,
    "SELF_RELEASED"
  );
});

test("keeps featured-artist and service evidence out of self-release verdicts", () => {
  assert.equal(classifySigningEvidence({ rawText: "℗ 2026 Republic Records", artistName: "Guest", isPrimaryArtist: false, rules }).verdict, "AMBIGUOUS");
  assert.equal(classifySigningEvidence({ rawText: "℗ 2026 DistroKid", artistName: "Example", isPrimaryArtist: true, rules }).verdict, "SERVICES_DISTRIBUTOR");
});

test("lets recent label evidence outweigh an old self-release", () => {
  const verdict = deriveSigningVerdict([
    { verdict: "SELF_RELEASED", confidence: 0.9, observedAt: new Date("2020-01-01T00:00:00.000Z"), subjectRef: "old-album", sourceUrl: "https://example.com/old" },
    { verdict: "MAJOR", confidence: 0.95, observedAt: new Date("2026-01-01T00:00:00.000Z"), subjectRef: "new-album", sourceUrl: "https://example.com/new" },
  ], new Date("2026-01-02T00:00:00.000Z"));

  assert.equal(verdict.verdict, "MAJOR");
  assert.ok(verdict.confidence > 0.5);
  assert.match(verdict.reasons[0], /new-album/);
});
