import { describe, expect, it } from 'vitest';
import { evaluateJiraIssueRisk } from '../../src/backend/intelligence/assessor.js';
import type { IncidentRecord, JiraIssueContext } from '../../src/shared/types/index.js';

const approvedIncident: IncidentRecord = {
  id: 'inc-pay-1',
  title: 'Duplicate Payment Processing During Gateway Retries',
  affectedService: 'Billing Service',
  affectedComponent: 'Payment Gateway',
  category: 'Concurrency & Idempotency',
  severity: 'critical',
  failureTrigger: 'Retry loop triggered on 504 timeout without idempotency key.',
  rootCause: 'Missing idempotency check in payment retry worker.',
  impact: 'Double billing',
  detectionMethod: 'Alert',
  resolution: 'Added idempotency key',
  preventionMeasures: ['Review idempotency handling', 'Verify retry limits'],
  technicalKeywords: ['payment', 'retry', 'idempotency', 'timeout'],
  originalUrl: 'https://example.atlassian.net/wiki/spaces/ENG/pages/111111',
  sourcePageId: '111111',
  status: 'approved',
  isSynthetic: false,
  extractionMetadata: {
    source: 'confluence-page',
    extractedFields: ['title', 'rootCause', 'preventionMeasures'],
    missingFields: [],
    parserNotes: [],
    extractedAt: '2026-01-01T00:00:00.000Z'
  },
  importedAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

const baseIssue: JiraIssueContext = {
  issueKey: 'PAY-200',
  issueId: '200',
  summary: 'Implement automatic payment retry functionality',
  description: 'Add automatic retry on payment gateway timeouts in Billing Service.',
  issueType: 'Story',
  projectKey: 'PAY',
  projectName: 'Billing',
  components: ['Payment Gateway'],
  labels: ['retry'],
  priority: 'High',
  status: 'To Do',
  url: 'https://example.atlassian.net/browse/PAY-200',
  updatedAt: '2026-02-01T00:00:00.000Z',
  relatedUnresolvedIssues: [{ key: 'PAY-198', summary: 'Timeout spikes', status: 'Open', issueType: 'Bug' }]
};

describe('Intelligent Risk Assessment Engine', () => {
  it('returns REVIEW REQUIRED with full explanation and safeguard checklist on match', () => {
    const assessment = evaluateJiraIssueRisk(baseIssue, [approvedIncident]);
    expect(assessment.outcome).toBe('REVIEW REQUIRED');
    expect(assessment.matches.length).toBe(1);
    expect(assessment.suggestedSafeguards.map((s) => s.title)).toContain(
      'Review idempotency handling'
    );
    expect(assessment.explanation.safetyNotice).toContain('not prove that a change is safe');
    expect(assessment.explanation.safetyNotice).toContain('not a statistically validated failure probability');
  });

  it('returns ADDITIONAL INFORMATION NEEDED when issue lacks description/components and has no match', () => {
    const sparseIssue: JiraIssueContext = {
      ...baseIssue,
      issueKey: 'ENG-1',
      summary: 'Update config',
      description: '',
      components: [],
      labels: [],
      relatedUnresolvedIssues: []
    };
    const assessment = evaluateJiraIssueRisk(sparseIssue, [approvedIncident]);
    expect(assessment.outcome).toBe('ADDITIONAL INFORMATION NEEDED');
    expect(assessment.missingInformationFlags.length).toBeGreaterThanOrEqual(2);
  });

  it('returns NO RELEVANT PATTERN FOUND with safety disclaimer when well-documented issue has no match', () => {
    const wellDocumentedUnrelated: JiraIssueContext = {
      ...baseIssue,
      issueKey: 'UI-45',
      projectKey: 'UI',
      projectName: 'Public Website',
      summary: 'Adjust marketing banner typography spacing',
      description:
        'Update CSS margin and line-height in the public landing page hero section for mobile viewports.',
      components: ['Public Landing Page'],
      labels: ['css'],
      relatedUnresolvedIssues: []
    };
    const assessment = evaluateJiraIssueRisk(wellDocumentedUnrelated, [approvedIncident]);
    expect(assessment.outcome).toBe('NO RELEVANT PATTERN FOUND');
    expect(assessment.matches).toHaveLength(0);
    expect(assessment.explanation.safetyNotice).toContain('does not prove');
  });
});
