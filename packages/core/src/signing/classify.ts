import type { SigningClassification, SigningRule, SigningRules, SigningVerdict } from "./types";

const GENERIC_SINGLE_WORD_TERMS = new Set([
  "artist",
  "entertainment",
  "management",
  "music",
  "publishing",
  "record",
  "records",
  "recordings",
  "young",
]);

function normalized(value: string): string {
  return value.normalize("NFKD").replace(/[’‘]/g, "'").toLocaleLowerCase();
}

function validRule(rule: SigningRule): boolean {
  const term = normalized(rule.term).trim();
  const words = term.split(/\s+/).filter(Boolean);
  return term.length >= 4 && !(words.length === 1 && GENERIC_SINGLE_WORD_TERMS.has(words[0]));
}

export function containsSigningTerm(value: string, term: string): boolean {
  const escaped = normalized(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(normalized(value));
}

function firstMatch(value: string, rules: SigningRule[], allowGeneric = false): SigningRule | null {
  return [...rules]
    .filter((rule) => allowGeneric || validRule(rule))
    .sort((left, right) => right.term.length - left.term.length)
    .find((rule) => containsSigningTerm(value, rule.term)) ?? null;
}

function result(verdict: SigningVerdict, confidence: number, reason: string, matchedTerms: string[] = []): SigningClassification {
  return { verdict, confidence, reasons: [reason], matchedTerms };
}

export function classifySigningEvidence({
  rawText,
  artistName,
  isPrimaryArtist,
  rules,
}: {
  rawText: string | null;
  artistName: string;
  isPrimaryArtist: boolean;
  rules: SigningRules;
}): SigningClassification {
  if (!isPrimaryArtist) {
    return result("AMBIGUOUS", 0.2, "Featured or collaborating artist; this evidence belongs to the track's primary artist.");
  }
  if (!rawText) return result("AMBIGUOUS", 0.1, "No signing text was available.");

  const hard = firstMatch(rawText, rules.hard);
  if (hard) return result(hard.tier === "INDIE_LABEL" ? "INDIE_LABEL" : "MAJOR", 0.95, `Hard label match: ${hard.term}.`, [hard.term]);

  const soft = firstMatch(rawText, rules.soft);
  if (soft) return result("SERVICES_DISTRIBUTOR", 0.7, `Services or distributor match: ${soft.term}.`, [soft.term]);

  const keep = firstMatch(rawText, rules.keep);
  if (keep) return result("SELF_RELEASED", 0.85, `Self-release match: ${keep.term}.`, [keep.term]);

  if (/\b(?:under\s+exclusive\s+licen[cs]e\s+to|licen[cs]ed\s+to|an?\s+(?:imprint|division)\s+of|distributed\s+by|marketed\s+by|powered\s+by|administered\s+by|via)\b/i.test(rawText)) {
    return result("AMBIGUOUS", 0.4, "Licensing or distribution language names an unrecognized organization.");
  }

  const negative = firstMatch(rawText, rules.negative, true);
  if (containsSigningTerm(rawText, artistName)) {
    if (negative) {
      return result("AMBIGUOUS", 0.35, `Artist-name ownership is qualified by organization language: ${negative.term}.`, [negative.term]);
    }
    return result("SELF_RELEASED", 0.45, "Copyright owner matches the primary artist name.", [artistName]);
  }

  return result("AMBIGUOUS", 0.2, "Copyright owner did not match a vetted rule or the primary artist name.");
}
