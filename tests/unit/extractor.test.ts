import { describe, expect, it } from 'vitest';
import { extractStructuredIncident } from '../../src/backend/incidents/extractor.js';
import { confluenceStorageToStructuredText } from '../../src/backend/utils/text.js';

describe('Structured Incident Extraction', () => {
  it('extracts structured Confluence postmortem headings accurately', () => {
    const html = `
      <p><strong>Affected Service:</strong> Checkout Billing API</p>
      <p><strong>Affected Component:</strong> Payment Gateway</p>
      <p><strong>Category:</strong> Concurrency &amp; Idempotency</p>
      <p><strong>Severity:</strong> SEV-1 Critical</p>
      <h2>Failure Trigger</h2>
      <p>Automatic retry ran on HTTP 504 timeout without persisting an idempotency key.</p>
      <h2>Root Cause</h2>
      <p>Retry worker re-sent charge request after gateway already committed the charge.</p>
      <h2>Impact</h2>
      <p>Duplicate customer charges on 42 orders.</p>
      <h2>Detection Method</h2>
      <p>Reconciliation mismatch alert.</p>
      <h2>Resolution</h2>
      <p>Added mandatory Idempotency-Key lock before retry dispatch.</p>
      <h2>Prevention Measures</h2>
      <ul>
        <li>Persist deterministic idempotency keys prior to any payment retry</li>
        <li>Cap retry count and add integration test for 504 timeout duplicate charge</li>
      </ul>
      <p><strong>Technical Keywords:</strong> payment, retry, idempotency, 504</p>
    `;

    const structuredText = confluenceStorageToStructuredText(html);
    const extracted = extractStructuredIncident({
      title: 'INC-204: Duplicate Payment Charges',
      structuredText,
      originalUrl: 'https://example.atlassian.net/wiki/spaces/ENG/pages/554433',
      sourcePageId: '554433'
    });

    expect(extracted.title).toBe('INC-204: Duplicate Payment Charges');
    expect(extracted.affectedService).toBe('Checkout Billing API');
    expect(extracted.affectedComponent).toBe('Payment Gateway');
    expect(extracted.category).toBe('Concurrency & Idempotency');
    expect(extracted.severity).toBe('critical');
    expect(extracted.failureTrigger).toContain('HTTP 504 timeout');
    expect(extracted.rootCause).toContain('already committed');
    expect(extracted.preventionMeasures).toHaveLength(2);
    expect(extracted.technicalKeywords).toContain('idempotency');
    expect(extracted.extractionMetadata.missingFields).toHaveLength(0);
  });

  it('never invents missing root cause or prevention measures', () => {
    const html = `
      <p><strong>Affected Service:</strong> Notification Worker</p>
      <h2>Impact</h2>
      <p>Delayed emails by 15 minutes.</p>
    `;

    const structuredText = confluenceStorageToStructuredText(html);
    const extracted = extractStructuredIncident({
      title: 'INC-210: Delayed Notification Delivery',
      structuredText,
      originalUrl: 'https://example.atlassian.net/wiki/spaces/ENG/pages/778899',
      sourcePageId: '778899'
    });

    expect(extracted.rootCause).toBe('');
    expect(extracted.preventionMeasures).toEqual([]);
    expect(extracted.failureTrigger).toBe('');
    expect(extracted.extractionMetadata.missingFields).toContain('rootCause');
    expect(extracted.extractionMetadata.missingFields).toContain('preventionMeasures');
    expect(extracted.extractionMetadata.parserNotes.length).toBeGreaterThan(0);
  });
});
