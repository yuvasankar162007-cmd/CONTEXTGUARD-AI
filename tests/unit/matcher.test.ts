import { describe, expect, it } from 'vitest';
import { matchIssueToIncidents } from '../../src/backend/intelligence/matcher.js';
import type { IncidentRecord, JiraIssueContext } from '../../src/shared/types/index.js';

function makeIncident(overrides: Partial<IncidentRecord> = {}): IncidentRecord {
  return {
    id: 'inc-1',
    title: 'Duplicate Payment Charges on Retry',
    affectedService: 'Billing Service',
    affectedComponent: 'Payment Gateway',
    category: 'Concurrency & Idempotency',
    severity: 'critical',
    failureTrigger: 'Retry loop fired after 504 gateway timeout without idempotency key.',
    rootCause: 'Missing idempotency protection caused duplicate payment processing on retry.',
    impact: 'Customers charged twice.',
    detectionMethod: 'Reconciliation alert',
    resolution: 'Added Idempotency-Key persistence.',
    preventionMeasures: [
      'Enforce idempotency key on all payment retries',
      'Limit retry attempts with exponential backoff'
    ],
    technicalKeywords: ['payment', 'retry', 'idempotency', 'duplicate', 'timeout'],
    originalUrl: 'https://example.atlassian.net/wiki/spaces/ENG/pages/111111',
    sourcePageId: '111111',
    status: 'approved',
    isSynthetic: false,
    extractionMetadata: {
      source: 'confluence-page',
      extractedFields: ['title', 'rootCause'],
      missingFields: [],
      parserNotes: [],
      extractedAt: '2026-01-01T00:00:00.000Z'
    },
    importedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

function makeIssue(overrides: Partial<JiraIssueContext> = {}): JiraIssueContext {
  return {
    issueKey: 'PAY-142',
    issueId: '10042',
    summary: 'Implement automatic payment retry functionality on gateway timeouts',
    description:
      'Add retry logic in Billing Service when Payment Gateway returns 504 timeouts to avoid dropped charges.',
    issueType: 'Story',
    projectKey: 'PAY',
    projectName: 'Billing Platform',
    components: ['Payment Gateway'],
    labels: ['retry', 'payments'],
    priority: 'High',
    status: 'In Progress',
    url: 'https://example.atlassian.net/browse/PAY-142',
    updatedAt: '2026-02-01T00:00:00.000Z',
    relatedUnresolvedIssues: [],
    ...overrides
  };
}

describe('Deterministic Context Matching Engine', () => {
  it('produces Strong Match with traceable signals when component, trigger, and keywords align', () => {
    const matches = matchIssueToIncidents(makeIssue(), [makeIncident()]);
    expect(matches).toHaveLength(1);
    expect(matches[0].matchStrength).toBe('Strong Match');
    expect(matches[0].deterministicScore).toBeGreaterThanOrEqual(60);
    expect(matches[0].signals.find((s) => s.dimension === 'component')?.matchedTerms).toContain(
      'Payment Gateway'
    );
    expect(matches[0].evidence.length).toBeGreaterThan(0);
  });

  it('ignores draft and archived incidents', () => {
    const draft = makeIncident({ id: 'inc-draft', status: 'draft' });
    const archived = makeIncident({ id: 'inc-arch', status: 'archived' });
    const matches = matchIssueToIncidents(makeIssue(), [draft, archived]);
    expect(matches).toHaveLength(0);
  });

  it('returns empty matches when issue has unrelated domain and components', () => {
    const unrelatedIssue = makeIssue({
      issueKey: 'DOC-9',
      projectKey: 'DOC',
      projectName: 'Marketing Web',
      summary: 'Update marketing footer copyright year',
      description: 'Change 2025 to 2026 in static footer template.',
      components: ['Marketing Website'],
      labels: ['copy']
    });
    const matches = matchIssueToIncidents(unrelatedIssue, [makeIncident()]);
    expect(matches).toHaveLength(0);
  });

  it('prevents false positives from a single generic word overlap in project name', () => {
    const singleWordIssue = makeIssue({
      issueKey: 'PAY-999',
      summary: 'Update footer copyright year',
      description: 'Change 2025 to 2026 in legal disclaimer copy.',
      components: ['Legal Footer'],
      labels: ['copy']
    });
    const matches = matchIssueToIncidents(singleWordIssue, [makeIncident()]);
    expect(matches).toHaveLength(0);
  });
});
