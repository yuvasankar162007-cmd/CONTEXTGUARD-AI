import { AppSettings, MatchingWeights, MatchThresholds } from '../types/index.js';

export const PRODUCT_NAME = 'ContextGuard AI';
export const PRODUCT_TAGLINE = "Turn Yesterday's Failures into Tomorrow's Safeguards.";

export const DEFAULT_MATCHING_WEIGHTS: MatchingWeights = {
  component: 25,
  service: 15,
  keywords: 25,
  failureTrigger: 15,
  description: 10,
  prevention: 10
};

export const DEFAULT_MATCH_THRESHOLDS: MatchThresholds = {
  strongMatchMin: 60,
  moderateMatchMin: 35,
  weakMatchMin: 18
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  weights: DEFAULT_MATCHING_WEIGHTS,
  thresholds: DEFAULT_MATCH_THRESHOLDS,
  requireDescriptionMinChars: 25,
  maxMatchesPerAssessment: 5
};

export const INCIDENT_CATEGORIES = [
  'Payment & Billing',
  'Concurrency & Idempotency',
  'Database & Migrations',
  'Authentication & Authorization',
  'API & Integration',
  'Caching & State',
  'Infrastructure & Deployment',
  'Rate Limiting & Resilience',
  'Data Integrity',
  'Uncategorized'
] as const;

export const SAFETY_DISCLAIMER_NON_PROBABILITY =
  'Match strength is a deterministic, rule-weighted similarity indicator based on recorded incident attributes—it is not a statistically validated failure probability.';

export const SAFETY_DISCLAIMER_NO_GUARANTEE =
  'Absence of matching historical incidents does not prove that a change is safe to deploy. Always follow standard code review, testing, and release checks.';

export const STORAGE_KEYS = {
  SETTINGS: 'contextguard:settings:v1',
  SYNC_METADATA: 'contextguard:sync-metadata:v1',
  INCIDENT_IDS_INDEX: 'contextguard:index:incidents:v1',
  ASSESSMENT_IDS_INDEX: 'contextguard:index:assessments:v1',
  AUDIT_IDS_INDEX: 'contextguard:index:audits:v1'
} as const;
