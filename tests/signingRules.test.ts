import assert from "node:assert/strict";
import test from "node:test";
import { classifyPcLine, parseSigningRules } from "../scripts/researchSpotifyPlaylists";

const rules = {
  hard: ["Republic Records", "UMG"],
  soft: ["DistroKid"],
  keep: ["self-released", "artist owned"],
};

test("parses hard, soft, and keep sections from the rules document", () => {
  const html = `Hard Exclusion Terms<ul><li>Republic Records</li></ul>
    Soft Review Terms<ul><li>DistroKid</li></ul>
    Terms That Should Not Automatically Exclude<ul><li>self-released</li></ul>
    Recommended Matching Logic`;
  assert.deepEqual(parseSigningRules(html), {
    hard: ["Republic Records"],
    soft: ["DistroKid"],
    keep: ["self-released"],
  });
});

test("classifies known labels, distributors, artist-owned releases, and collaborators", () => {
  assert.equal(classifyPcLine("℗ 2026 Republic Records", "Example", true, rules).status, "LIKELY_SIGNED");
  assert.equal(classifyPcLine("℗ 2026 DistroKid", "Example", true, rules).status, "REVIEW");
  assert.equal(classifyPcLine("℗ 2026 Example", "Example", true, rules).status, "LIKELY_UNSIGNED");
  assert.equal(
    classifyPcLine("℗ 2026 Example under exclusive license to Unknown Records", "Example", true, rules).status,
    "REVIEW",
  );
  assert.equal(classifyPcLine("℗ 2026 Republic Records", "Guest", false, rules).status, "REVIEW");
});
