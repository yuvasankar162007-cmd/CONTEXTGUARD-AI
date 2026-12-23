import { AppSettings, IncidentRecord, IncidentSeverity, IncidentStatus, MatchingWeights } from '../../shared/types/index.js';

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: string;

  constructor(code: string, message: string, statusCode = 400, details?: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function parseConfluencePageId(input: string): { pageId: string; normalizedUrl?: string } {
  const trimmed = (input ?? '').trim();
  if (!trimmed) {
    throw new AppError('INVALID_INPUT', 'Please provide a Confluence page ID or URL.');
  }

  if (/^\d{4,20}$/.test(trimmed)) {
    return { pageId: trimmed };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new AppError(
      'INVALID_CONFLUENCE_REFERENCE',
      'Invalid Confluence page reference. Enter a numeric Confluence page ID or a full Confluence page URL.'
    );
  }

  if (!['https:', 'http:'].includes(parsedUrl.protocol)) {
    throw new AppError('INVALID_CONFLUENCE_REFERENCE', 'Confluence URL must use HTTP or HTTPS.');
  }

  // Matches /wiki/spaces/<SPACE>/pages/<PAGE_ID>/... or /wiki/pages/viewpage.action?pageId=<PAGE_ID>
  const pagesPathMatch = parsedUrl.pathname.match(/\/pages\/(\d{4,20})(?:\/|$)/);
  if (pagesPathMatch?.[1]) {
    return { pageId: pagesPathMatch[1], normalizedUrl: trimmed };
  }

  const queryPageId = parsedUrl.searchParams.get('pageId');
  if (queryPageId && /^\d{4,20}$/.test(queryPageId)) {
    return { pageId: queryPageId, normalizedUrl: trimmed };
  }

  throw new AppError(
    'INVALID_CONFLUENCE_REFERENCE',
    'Could not find a numeric Confluence page ID in the provided URL. Supported formats include .../pages/<id>/... or ?pageId=<id>.'
  );
}

export function validateJiraIssueKey(input: string): string {
  const trimmed = (input ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,29}-\d{1,10}$/.test(trimmed)) {
    throw new AppError(
      'INVALID_ISSUE_KEY',
      `Invalid Jira issue key "${input}". Expected format like PROJ-123.`
    );
  }
  return trimmed;
}

export function sanitizeString(value: unknown, maxLength = 2000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

export function sanitizeStringArray(value: unknown, maxItems = 25, maxItemLength = 300): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().slice(0, maxItemLength);
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

const VALID_SEVERITIES = new Set<IncidentSeverity>(['critical', 'high', 'medium', 'low', 'unknown']);
const VALID_STATUSES = new Set<IncidentStatus>(['draft', 'approved', 'archived']);

export function validateIncidentUpdate(
  existing: IncidentRecord,
  patch: Partial<IncidentRecord>
): IncidentRecord {
  const title = sanitizeString(patch.title ?? existing.title, 200);
  if (!title) {
    throw new AppError('INVALID_INPUT', 'Incident title cannot be empty.');
  }

  const severity = patch.severity && VALID_SEVERITIES.has(patch.severity) ? patch.severity : existing.severity;
  const status = patch.status && VALID_STATUSES.has(patch.status) ? patch.status : existing.status;

  const updated: IncidentRecord = {
    ...existing,
    title,
    affectedService: sanitizeString(patch.affectedService ?? existing.affectedService, 120) || 'Unspecified',
    affectedComponent: sanitizeString(patch.affectedComponent ?? existing.affectedComponent, 120) || 'Unspecified',
    category: sanitizeString(patch.category ?? existing.category, 80) || 'Uncategorized',
    severity,
    failureTrigger: sanitizeString(patch.failureTrigger ?? existing.failureTrigger, 1500),
    rootCause: sanitizeString(patch.rootCause ?? existing.rootCause, 2000),
    impact: sanitizeString(patch.impact ?? existing.impact, 1500),
    detectionMethod: sanitizeString(patch.detectionMethod ?? existing.detectionMethod, 1000),
    resolution: sanitizeString(patch.resolution ?? existing.resolution, 2000),
    preventionMeasures:
      patch.preventionMeasures !== undefined
        ? sanitizeStringArray(patch.preventionMeasures, 20, 300)
        : existing.preventionMeasures,
    technicalKeywords:
      patch.technicalKeywords !== undefined
        ? sanitizeStringArray(patch.technicalKeywords, 25, 60)
        : existing.technicalKeywords,
    status,
    updatedAt: new Date().toISOString(),
    approvedAt: status === 'approved' ? existing.approvedAt ?? new Date().toISOString() : existing.approvedAt
  };

  return updated;
}

export function validateSettings(input: Partial<AppSettings>, fallback: AppSettings): AppSettings {
  const clampWeight = (val: unknown, def: number): number => {
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0 || num > 100) return def;
    return Math.round(num);
  };

  const weights: MatchingWeights = {
    component: clampWeight(input.weights?.component, fallback.weights.component),
    service: clampWeight(input.weights?.service, fallback.weights.service),
    keywords: clampWeight(input.weights?.keywords, fallback.weights.keywords),
    failureTrigger: clampWeight(input.weights?.failureTrigger, fallback.weights.failureTrigger),
    description: clampWeight(input.weights?.description, fallback.weights.description),
    prevention: clampWeight(input.weights?.prevention, fallback.weights.prevention)
  };

  const weightSum =
    weights.component +
    weights.service +
    weights.keywords +
    weights.failureTrigger +
    weights.description +
    weights.prevention;
  if (weightSum <= 0) {
    throw new AppError('INVALID_SETTINGS', 'At least one matching weight must be greater than 0.');
  }

  const weakMin = clampWeight(input.thresholds?.weakMatchMin, fallback.thresholds.weakMatchMin);
  const modMin = clampWeight(input.thresholds?.moderateMatchMin, fallback.thresholds.moderateMatchMin);
  const strongMin = clampWeight(input.thresholds?.strongMatchMin, fallback.thresholds.strongMatchMin);

  if (!(weakMin < modMin && modMin < strongMin)) {
    throw new AppError(
      'INVALID_SETTINGS',
      'Thresholds must satisfy: Weak Match < Moderate Match < Strong Match.'
    );
  }

  const minChars = Number(input.requireDescriptionMinChars ?? fallback.requireDescriptionMinChars);
  const maxMatches = Number(input.maxMatchesPerAssessment ?? fallback.maxMatchesPerAssessment);

  return {
    weights,
    thresholds: {
      weakMatchMin: weakMin,
      moderateMatchMin: modMin,
      strongMatchMin: strongMin
    },
    requireDescriptionMinChars: Number.isFinite(minChars) && minChars >= 0 && minChars <= 500 ? Math.round(minChars) : fallback.requireDescriptionMinChars,
    maxMatchesPerAssessment: Number.isFinite(maxMatches) && maxMatches >= 1 && maxMatches <= 15 ? Math.round(maxMatches) : fallback.maxMatchesPerAssessment
  };
}

export function nonEmptyIndexString(value: string, fallback = 'Unspecified'): string {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed.slice(0, 200) : fallback;
}
