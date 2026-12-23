import { randomUUID } from 'node:crypto';
import {
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus
} from '../../shared/types/index.js';
import { ConfluenceClient } from '../confluence/client.js';
import { StorageRepository } from '../storage/repository.js';
import { normalizeText } from '../utils/text.js';
import { AppError, sanitizeString, sanitizeStringArray, validateIncidentUpdate } from '../utils/validation.js';
import { extractStructuredIncident } from './extractor.js';

export interface IncidentFilterParams {
  query?: string;
  component?: string;
  category?: string;
  status?: IncidentStatus | 'all';
}

export interface CreateManualIncidentInput {
  title: string;
  affectedService?: string;
  affectedComponent?: string;
  category?: string;
  severity?: IncidentSeverity;
  failureTrigger?: string;
  rootCause?: string;
  impact?: string;
  detectionMethod?: string;
  resolution?: string;
  preventionMeasures?: string[];
  technicalKeywords?: string[];
  originalUrl?: string;
  sourcePageId?: string;
  approveImmediately?: boolean;
}

const SYNTHETIC_DEMO_INCIDENTS: Array<Omit<IncidentRecord, 'id' | 'importedAt' | 'updatedAt' | 'approvedAt'>> = [
  {
    title: 'SYNTHETIC DEMO: Duplicate Payment Processing During Gateway Retries',
    affectedService: 'Billing & Checkout Service',
    affectedComponent: 'Payment Gateway',
    category: 'Concurrency & Idempotency',
    severity: 'critical',
    failureTrigger: 'Automatic HTTP retry loop executed on client timeout without idempotency key persistence.',
    rootCause: 'Payment retry worker re-dispatched charge requests after 504 gateway timeouts while downstream processor had already committed the initial transaction.',
    impact: 'Customers charged twice for single checkout sessions; manual refund reconciliation required.',
    detectionMethod: 'Merchant reconciliation mismatch alert and customer support escalations.',
    resolution: 'Enforced mandatory Idempotency-Key header generated per checkout attempt and persisted transaction lock before retry.',
    preventionMeasures: [
      'Enforce deterministic idempotency key generation and persistence before any payment retry',
      'Cap automatic retry attempts with jittered exponential backoff and non-retryable status checks',
      'Add integration tests simulating 504 timeout after charge commit to verify zero duplicate charges'
    ],
    technicalKeywords: ['payment', 'retry', 'idempotency', 'duplicate', 'checkout', 'timeout', 'webhook'],
    originalUrl: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/900101',
    sourcePageId: 'SYNTHETIC-900101',
    status: 'approved',
    isSynthetic: true,
    extractionMetadata: {
      source: 'synthetic-demo',
      extractedFields: ['title', 'affectedService', 'affectedComponent', 'category', 'severity', 'failureTrigger', 'rootCause', 'impact', 'detectionMethod', 'resolution', 'preventionMeasures', 'technicalKeywords'],
      missingFields: [],
      parserNotes: ['Synthetic demonstration record for testing and evaluation. Replace with real Confluence incident imports in production.'],
      extractedAt: '2026-01-15T10:00:00.000Z'
    }
  },
  {
    title: 'SYNTHETIC DEMO: Database Migration Table Lock Outage on Orders Table',
    affectedService: 'Order Management API',
    affectedComponent: 'Orders Database',
    category: 'Database & Migrations',
    severity: 'high',
    failureTrigger: 'Blocking ALTER TABLE ADD COLUMN with non-null default executed during peak traffic.',
    rootCause: 'Schema migration acquired an AccessExclusiveLock on orders table, queuing all read/write transactions and exhausting API connection pool.',
    impact: '22 minutes of elevated 503 errors across order placement and status endpoints.',
    detectionMethod: 'PostgreSQL lock-wait saturation monitor and API latency SLO burn alert.',
    resolution: 'Terminated blocking migration session and deployed expand-and-contract two-phase migration.',
    preventionMeasures: [
      'Run expand-and-contract online schema migrations with lock_timeout configured',
      'Validate migration SQL against staging table volume before production rollout',
      'Monitor active DB connection pool saturation during deployment windows'
    ],
    technicalKeywords: ['migration', 'database', 'lock', 'postgres', 'schema', 'orders', 'connection', 'pool'],
    originalUrl: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/900102',
    sourcePageId: 'SYNTHETIC-900102',
    status: 'approved',
    isSynthetic: true,
    extractionMetadata: {
      source: 'synthetic-demo',
      extractedFields: ['title', 'affectedService', 'affectedComponent', 'category', 'severity', 'failureTrigger', 'rootCause', 'impact', 'detectionMethod', 'resolution', 'preventionMeasures', 'technicalKeywords'],
      missingFields: [],
      parserNotes: ['Synthetic demonstration record for testing and evaluation.'],
      extractedAt: '2026-01-16T10:00:00.000Z'
    }
  },
  {
    title: 'SYNTHETIC DEMO: Stale Permission Cache After OAuth Role Revocation',
    affectedService: 'Identity & Access Service',
    affectedComponent: 'Auth Session Cache',
    category: 'Authentication & Authorization',
    severity: 'high',
    failureTrigger: 'Role revocation event failed to invalidate Redis permission cache before TTL expiry.',
    rootCause: 'Permission check middleware trusted cached JWT claims and Redis entries for 30 minutes without listening to revocation events.',
    impact: 'Revoked workspace members retained read access to sensitive endpoints until cache TTL elapsed.',
    detectionMethod: 'Security audit log anomaly review.',
    resolution: 'Published synchronous cache invalidation event on role change and shortened authorization cache TTL.',
    preventionMeasures: [
      'Invalidate authorization cache synchronously on role or token revocation',
      'Verify permission checks against fresh revocation state for write endpoints',
      'Add automated authorization regression tests for revoked user sessions'
    ],
    technicalKeywords: ['auth', 'oauth', 'token', 'cache', 'redis', 'permission', 'revocation', 'ttl'],
    originalUrl: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/900103',
    sourcePageId: 'SYNTHETIC-900103',
    status: 'approved',
    isSynthetic: true,
    extractionMetadata: {
      source: 'synthetic-demo',
      extractedFields: ['title', 'affectedService', 'affectedComponent', 'category', 'severity', 'failureTrigger', 'rootCause', 'impact', 'detectionMethod', 'resolution', 'preventionMeasures', 'technicalKeywords'],
      missingFields: [],
      parserNotes: ['Synthetic demonstration record for testing and evaluation.'],
      extractedAt: '2026-01-17T10:00:00.000Z'
    }
  }
];

export class IncidentService {
  private readonly repo: StorageRepository;
  private readonly confluence: ConfluenceClient;

  constructor(repo: StorageRepository, confluence: ConfluenceClient) {
    this.repo = repo;
    this.confluence = confluence;
  }

  async importFromConfluence(reference: string): Promise<{
    incident: IncidentRecord;
    alreadyExisted: boolean;
  }> {
    const page = await this.confluence.getPageByReference(reference);
    const existing = await this.repo.findIncidentBySourcePageId(page.pageId);

    const extracted = extractStructuredIncident({
      title: page.title,
      structuredText: page.structuredText,
      originalUrl: page.url,
      sourcePageId: page.pageId,
      sourceSpaceId: page.spaceId
    });

    const now = new Date().toISOString();
    const record: IncidentRecord = {
      ...extracted,
      id: existing?.id ?? `inc-${randomUUID()}`,
      status: existing?.status === 'approved' ? 'draft' : existing?.status ?? 'draft',
      isSynthetic: false,
      importedAt: existing?.importedAt ?? now,
      updatedAt: now
    };

    await this.repo.saveIncident(record);
    await this.repo.updateSyncMetadata({ lastConfluenceImportAt: now });
    return {
      incident: record,
      alreadyExisted: Boolean(existing)
    };
  }

  async createManualIncident(input: CreateManualIncidentInput): Promise<IncidentRecord> {
    const title = sanitizeString(input.title, 200);
    if (!title) {
      throw new AppError('INVALID_INPUT', 'Incident title is required.');
    }

    const now = new Date().toISOString();
    const status: IncidentStatus = input.approveImmediately ? 'approved' : 'draft';
    const record: IncidentRecord = {
      id: `inc-${randomUUID()}`,
      title,
      affectedService: sanitizeString(input.affectedService, 120) || 'Unspecified',
      affectedComponent: sanitizeString(input.affectedComponent, 120) || 'Unspecified',
      category: sanitizeString(input.category, 80) || 'Uncategorized',
      severity: input.severity ?? 'unknown',
      failureTrigger: sanitizeString(input.failureTrigger, 1500),
      rootCause: sanitizeString(input.rootCause, 2000),
      impact: sanitizeString(input.impact, 1500),
      detectionMethod: sanitizeString(input.detectionMethod, 1000),
      resolution: sanitizeString(input.resolution, 2000),
      preventionMeasures: sanitizeStringArray(input.preventionMeasures ?? [], 20, 300),
      technicalKeywords: sanitizeStringArray(input.technicalKeywords ?? [], 25, 60),
      originalUrl: sanitizeString(input.originalUrl, 500) || 'Manual Entry (No Confluence URL)',
      sourcePageId: sanitizeString(input.sourcePageId, 80) || `MANUAL-${Date.now()}`,
      status,
      isSynthetic: false,
      extractionMetadata: {
        source: 'manual',
        extractedFields: ['title'],
        missingFields: [],
        parserNotes: ['Created manually by user inside ContextGuard AI.'],
        extractedAt: now
      },
      importedAt: now,
      updatedAt: now,
      approvedAt: status === 'approved' ? now : undefined
    };

    await this.repo.saveIncident(record);
    await this.repo.updateSyncMetadata({});
    return record;
  }

  async updateIncident(id: string, patch: Partial<IncidentRecord>): Promise<IncidentRecord> {
    const existing = await this.repo.getIncident(id);
    if (!existing) {
      throw new AppError('INCIDENT_NOT_FOUND', `Incident "${id}" was not found.`, 404);
    }
    const updated = validateIncidentUpdate(existing, patch);
    await this.repo.saveIncident(updated);
    await this.repo.updateSyncMetadata({});
    return updated;
  }

  async approveIncident(id: string): Promise<IncidentRecord> {
    return this.updateIncident(id, { status: 'approved' });
  }

  async archiveIncident(id: string): Promise<IncidentRecord> {
    return this.updateIncident(id, { status: 'archived' });
  }

  async deleteIncident(id: string): Promise<void> {
    const deleted = await this.repo.deleteIncident(id);
    if (!deleted) {
      throw new AppError('INCIDENT_NOT_FOUND', `Incident "${id}" was not found.`, 404);
    }
    await this.repo.updateSyncMetadata({});
  }

  async listIncidents(filters: IncidentFilterParams = {}): Promise<IncidentRecord[]> {
    const statusFilter =
      filters.status && filters.status !== 'all' ? filters.status : undefined;
    const all = await this.repo.listIncidents(statusFilter);

    const q = normalizeText(filters.query ?? '');
    const comp = normalizeText(filters.component ?? '');
    const cat = normalizeText(filters.category ?? '');

    return all.filter((inc) => {
      if (comp && comp !== 'all' && !normalizeText(inc.affectedComponent).includes(comp)) {
        return false;
      }
      if (cat && cat !== 'all' && !normalizeText(inc.category).includes(cat)) {
        return false;
      }
      if (q) {
        const haystack = normalizeText(
          [
            inc.title,
            inc.affectedService,
            inc.affectedComponent,
            inc.category,
            inc.failureTrigger,
            inc.rootCause,
            inc.resolution,
            inc.technicalKeywords.join(' '),
            inc.preventionMeasures.join(' '),
            inc.sourcePageId
          ].join(' ')
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  async loadSyntheticDemoIncidents(): Promise<{ loadedCount: number; incidents: IncidentRecord[] }> {
    const existing = await this.repo.listIncidents();
    const existingSourceIds = new Set(existing.map((i) => i.sourcePageId));
    const now = new Date().toISOString();
    const created: IncidentRecord[] = [];

    for (const template of SYNTHETIC_DEMO_INCIDENTS) {
      if (existingSourceIds.has(template.sourcePageId)) {
        continue;
      }
      const record: IncidentRecord = {
        ...template,
        id: `inc-${randomUUID()}`,
        importedAt: now,
        updatedAt: now,
        approvedAt: now
      };
      await this.repo.saveIncident(record);
      created.push(record);
    }

    await this.repo.updateSyncMetadata({});
    return { loadedCount: created.length, incidents: created };
  }

  async clearSyntheticDemoIncidents(): Promise<number> {
    return this.repo.clearSyntheticDemoIncidents();
  }
}
