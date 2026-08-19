export type SigningVerdict = "MAJOR" | "INDIE_LABEL" | "SERVICES_DISTRIBUTOR" | "SELF_RELEASED" | "AMBIGUOUS";
export type SigningRuleTier = "MAJOR" | "INDIE_LABEL" | "SERVICES_DISTRIBUTOR" | "SELF_RELEASED" | "NEGATIVE";

export interface SigningRule {
  term: string;
  tier: SigningRuleTier;
  note: string;
}

export interface SigningRules {
  version: string;
  hard: SigningRule[];
  soft: SigningRule[];
  keep: SigningRule[];
  negative: SigningRule[];
}

export interface SigningClassification {
  verdict: SigningVerdict;
  confidence: number;
  reasons: string[];
  matchedTerms: string[];
}

export interface SigningEvidenceForVerdict {
  verdict: SigningVerdict;
  confidence: number;
  observedAt: Date;
  subjectRef: string | null;
  sourceUrl: string;
}

export interface DerivedSigningVerdict {
  verdict: SigningVerdict;
  confidence: number;
  reasons: string[];
}
