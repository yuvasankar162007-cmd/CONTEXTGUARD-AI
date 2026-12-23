import { kvs, Sort, WhereConditions } from '@forge/kvs';
import {
  AppSettings,
  AssessmentRecord,
  AuditRecord,
  IncidentRecord,
  IncidentStatus,
  SyncMetadata
} from '../../shared/types/index.js';
import { DEFAULT_APP_SETTINGS, STORAGE_KEYS } from '../../shared/constants/index.js';
import { nonEmptyIndexString, validateSettings } from '../utils/validation.js';

interface IncidentEntityRow {
  id: string;
  title: string;
  affectedService: string;
  affectedComponent: string;
  category: string;
  severity: string;
  status: string;
  sourcePageId: string;
  updatedAt: string;
  record: IncidentRecord;
}

interface AssessmentEntityRow {
  id: string;
  issueKey: string;
  projectKey: string;
  outcome: string;
  matchStrength: string;
  assessedAt: string;
  record: AssessmentRecord;
}

interface AuditEntityRow {
  id: string;
  issueKey: string;
  assessmentId: string;
  decision: string;
  createdAt: string;
  record: AuditRecord;
}

export interface KvsAdapter {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  entityGet<T>(entityName: string, key: string): Promise<T | undefined>;
  entitySet<T>(entityName: string, key: string, value: T): Promise<void>;
  entityDelete(entityName: string, key: string): Promise<void>;
  entityQueryByPartition<T>(
    entityName: string,
    indexName: string,
    partitionValue: string,
    limit?: number
  ): Promise<T[]>;
}

const defaultKvsAdapter: KvsAdapter = {
  get: <T>(key: string) => kvs.get<T>(key),
  set: <T>(key: string, value: T) => kvs.set<T>(key, value),
  delete: (key: string) => kvs.delete(key),
  entityGet: <T>(entityName: string, key: string) => kvs.entity<T>(entityName).get(key),
  entitySet: <T>(entityName: string, key: string, value: T) =>
    kvs.entity<T>(entityName).set(key, value),
  entityDelete: (entityName: string, key: string) => kvs.entity(entityName).delete(key),
  entityQueryByPartition: async <T>(
    entityName: string,
    indexName: string,
    partitionValue: string,
    limit = 50
  ): Promise<T[]> => {
    const res = await kvs
      .entity<T>(entityName)
      .query()
      .index(indexName)
      .where(WhereConditions.equalTo(partitionValue))
      .sort(Sort.DESC)
      .limit(limit)
      .getMany();
    return res.results.map((r) => r.value);
  }
};

export function createInMemoryKvsAdapter(): KvsAdapter {
  const kv = new Map<string, unknown>();
  const entities = new Map<string, Map<string, unknown>>();

  const getBucket = (name: string) => {
    let bucket = entities.get(name);
    if (!bucket) {
      bucket = new Map();
      entities.set(name, bucket);
    }
    return bucket;
  };

  return {
    async get<T>(key: string) {
      return kv.get(key) as T | undefined;
    },
    async set<T>(key: string, value: T) {
      kv.set(key, structuredClone(value));
    },
    async delete(key: string) {
      kv.delete(key);
    },
    async entityGet<T>(entityName: string, key: string) {
      return getBucket(entityName).get(key) as T | undefined;
    },
    async entitySet<T>(entityName: string, key: string, value: T) {
      getBucket(entityName).set(key, structuredClone(value));
    },
    async entityDelete(entityName: string, key: string) {
      getBucket(entityName).delete(key);
    },
    async entityQueryByPartition<T>(
      entityName: string,
      _indexName: string,
      partitionValue: string,
      limit = 50
    ) {
      const bucket = getBucket(entityName);
      const rows = Array.from(bucket.values()) as Array<Record<string, any>>;
      return rows
        .filter((row) => Object.values(row).includes(partitionValue))
        .slice(0, limit) as T[];
    }
  };
}

export class StorageRepository {
  private readonly store: KvsAdapter;

  constructor(store: KvsAdapter = defaultKvsAdapter) {
    this.store = store;
  }

  private async readIdIndex(indexKey: string): Promise<string[]> {
    const list = await this.store.get<string[]>(indexKey);
    return Array.isArray(list) ? list : [];
  }

  private async addToIdIndex(indexKey: string, id: string): Promise<void> {
    const current = await this.readIdIndex(indexKey);
    if (!current.includes(id)) {
      await this.store.set(indexKey, [id, ...current]);
    }
  }

  private async removeFromIdIndex(indexKey: string, id: string): Promise<void> {
    const current = await this.readIdIndex(indexKey);
    const next = current.filter((item) => item !== id);
    await this.store.set(indexKey, next);
  }

  async saveIncident(record: IncidentRecord): Promise<IncidentRecord> {
    const row: IncidentEntityRow = {
      id: record.id,
      title: nonEmptyIndexString(record.title, 'Untitled Incident'),
      affectedService: nonEmptyIndexString(record.affectedService, 'Unspecified'),
      affectedComponent: nonEmptyIndexString(record.affectedComponent, 'Unspecified'),
      category: nonEmptyIndexString(record.category, 'Uncategorized'),
      severity: nonEmptyIndexString(record.severity, 'unknown'),
      status: nonEmptyIndexString(record.status, 'draft'),
      sourcePageId: nonEmptyIndexString(record.sourcePageId, 'manual'),
      updatedAt: nonEmptyIndexString(record.updatedAt, new Date().toISOString()),
      record
    };
    await this.store.entitySet('incident', record.id, row);
    await this.addToIdIndex(STORAGE_KEYS.INCIDENT_IDS_INDEX, record.id);
    return record;
  }

  async getIncident(id: string): Promise<IncidentRecord | undefined> {
    const row = await this.store.entityGet<IncidentEntityRow>('incident', id);
    return row?.record;
  }

  async listIncidents(statusFilter?: IncidentStatus): Promise<IncidentRecord[]> {
    const ids = await this.readIdIndex(STORAGE_KEYS.INCIDENT_IDS_INDEX);
    const loaded = await Promise.all(ids.map((id) => this.getIncident(id)));
    const incidents = loaded.filter((inc): inc is IncidentRecord => Boolean(inc));
    const filtered = statusFilter
      ? incidents.filter((inc) => inc.status === statusFilter)
      : incidents;
    return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async findIncidentBySourcePageId(sourcePageId: string): Promise<IncidentRecord | undefined> {
    const matches = await this.store.entityQueryByPartition<IncidentEntityRow>(
      'incident',
      'sourcePageId',
      sourcePageId,
      5
    );
    if (matches.length > 0 && matches[0]?.record) {
      return matches[0].record;
    }
    const all = await this.listIncidents();
    return all.find((inc) => inc.sourcePageId === sourcePageId);
  }

  async deleteIncident(id: string): Promise<boolean> {
    const existing = await this.getIncident(id);
    if (!existing) return false;
    await this.store.entityDelete('incident', id);
    await this.removeFromIdIndex(STORAGE_KEYS.INCIDENT_IDS_INDEX, id);
    return true;
  }

  async saveAssessment(record: AssessmentRecord): Promise<AssessmentRecord> {
    const row: AssessmentEntityRow = {
      id: record.id,
      issueKey: nonEmptyIndexString(record.issueKey, 'UNKNOWN'),
      projectKey: nonEmptyIndexString(record.projectKey, 'UNKNOWN'),
      outcome: nonEmptyIndexString(record.outcome, 'NO RELEVANT PATTERN FOUND'),
      matchStrength: nonEmptyIndexString(record.topMatchStrength, 'No Relevant Match Found'),
      assessedAt: nonEmptyIndexString(record.assessedAt, new Date().toISOString()),
      record
    };
    await this.store.entitySet('assessment', record.id, row);
    await this.addToIdIndex(STORAGE_KEYS.ASSESSMENT_IDS_INDEX, record.id);
    return record;
  }

  async getAssessment(id: string): Promise<AssessmentRecord | undefined> {
    const row = await this.store.entityGet<AssessmentEntityRow>('assessment', id);
    return row?.record;
  }

  async listAssessments(issueKey?: string): Promise<AssessmentRecord[]> {
    const ids = await this.readIdIndex(STORAGE_KEYS.ASSESSMENT_IDS_INDEX);
    const loaded = await Promise.all(ids.map((id) => this.getAssessment(id)));
    const all = loaded.filter((a): a is AssessmentRecord => Boolean(a));
    const filtered = issueKey
      ? all.filter((a) => a.issueKey.toUpperCase() === issueKey.toUpperCase())
      : all;
    return filtered.sort((a, b) => b.assessedAt.localeCompare(a.assessedAt));
  }

  async getLatestAssessmentForIssue(issueKey: string): Promise<AssessmentRecord | undefined> {
    const list = await this.listAssessments(issueKey);
    return list[0];
  }

  async saveAuditRecord(record: AuditRecord): Promise<AuditRecord> {
    const row: AuditEntityRow = {
      id: record.id,
      issueKey: nonEmptyIndexString(record.issueKey, 'UNKNOWN'),
      assessmentId: nonEmptyIndexString(record.assessmentId, 'unknown'),
      decision: nonEmptyIndexString(record.decision, 'approved-subtasks'),
      createdAt: nonEmptyIndexString(record.createdAt, new Date().toISOString()),
      record
    };
    await this.store.entitySet('audit', record.id, row);
    await this.addToIdIndex(STORAGE_KEYS.AUDIT_IDS_INDEX, record.id);
    return record;
  }

  async listAuditRecords(issueKey?: string): Promise<AuditRecord[]> {
    const ids = await this.readIdIndex(STORAGE_KEYS.AUDIT_IDS_INDEX);
    const loaded = await Promise.all(
      ids.map((id) => this.store.entityGet<AuditEntityRow>('audit', id))
    );
    const all = loaded
      .map((row) => row?.record)
      .filter((a): a is AuditRecord => Boolean(a));
    const filtered = issueKey
      ? all.filter((a) => a.issueKey.toUpperCase() === issueKey.toUpperCase())
      : all;
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getSettings(): Promise<AppSettings> {
    const saved = await this.store.get<Partial<AppSettings>>(STORAGE_KEYS.SETTINGS);
    if (!saved) return DEFAULT_APP_SETTINGS;
    try {
      return validateSettings(saved, DEFAULT_APP_SETTINGS);
    } catch {
      return DEFAULT_APP_SETTINGS;
    }
  }

  async saveSettings(next: Partial<AppSettings>): Promise<AppSettings> {
    const current = await this.getSettings();
    const validated = validateSettings(next, current);
    await this.store.set(STORAGE_KEYS.SETTINGS, validated);
    return validated;
  }

  async getSyncMetadata(): Promise<SyncMetadata> {
    const saved = await this.store.get<SyncMetadata>(STORAGE_KEYS.SYNC_METADATA);
    if (saved) return saved;
    return {
      importedPageCount: 0,
      syntheticIncidentCount: 0
    };
  }

  async updateSyncMetadata(patch: Partial<SyncMetadata>): Promise<SyncMetadata> {
    const current = await this.getSyncMetadata();
    const allIncidents = await this.listIncidents();
    const next: SyncMetadata = {
      ...current,
      ...patch,
      importedPageCount: allIncidents.filter((i) => !i.isSynthetic).length,
      syntheticIncidentCount: allIncidents.filter((i) => i.isSynthetic).length
    };
    await this.store.set(STORAGE_KEYS.SYNC_METADATA, next);
    return next;
  }

  async clearSyntheticDemoIncidents(): Promise<number> {
    const all = await this.listIncidents();
    const synthetic = all.filter((i) => i.isSynthetic);
    for (const item of synthetic) {
      await this.deleteIncident(item.id);
    }
    await this.updateSyncMetadata({});
    return synthetic.length;
  }
}
