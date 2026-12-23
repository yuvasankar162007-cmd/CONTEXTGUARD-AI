import type {
  AppContextInfo,
  AppSettings,
  AssessmentRecord,
  AuditRecord,
  DashboardOverview,
  IncidentRecord,
  IncidentSeverity,
  IncidentStatus,
  IntegrationDiagnostics,
  ResolverResponse
} from '../types/index.js';

export function isStandaloneBrowser(): boolean {
  try {
    return typeof window !== 'undefined' && window.parent === window;
  } catch {
    return false;
  }
}

async function callResolver<T>(fnName: string, payload?: Record<string, unknown>): Promise<T> {
  let res: ResolverResponse<T>;
  if (isStandaloneBrowser()) {
    const httpRes = await fetch(`/__local/invoke/${encodeURIComponent(fnName)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload ?? {})
    });
    res = (await httpRes.json()) as ResolverResponse<T>;
  } else {
    const { invoke } = await import('@forge/bridge');
    res = (await invoke(fnName, payload)) as ResolverResponse<T>;
  }
  if (!res || typeof res !== 'object') {
    throw new Error(`Invalid response from backend resolver "${fnName}".`);
  }
  if (!res.ok) {
    throw new Error(res.error?.message || `Resolver "${fnName}" failed.`);
  }
  return res.data as T;
}

export async function enableAtlassianTheme(): Promise<void> {
  if (isStandaloneBrowser()) return;
  try {
    const { view } = await import('@forge/bridge');
    await view.theme.enable();
  } catch {
    // Fallback gracefully when previewed outside Forge host iframe
  }
}

export async function getContextInfo(): Promise<AppContextInfo> {
  if (isStandaloneBrowser()) {
    return { moduleKey: 'contextguard-global-page' };
  }
  try {
    return await callResolver<AppContextInfo>('getContextInfo');
  } catch {
    return { moduleKey: 'contextguard-global-page' };
  }
}

export function getDashboardOverview(): Promise<DashboardOverview> {
  return callResolver<DashboardOverview>('getDashboardOverview');
}

export function listIncidents(filters: {
  query?: string;
  component?: string;
  category?: string;
  status?: IncidentStatus | 'all';
} = {}): Promise<IncidentRecord[]> {
  return callResolver<IncidentRecord[]>('listIncidents', filters);
}

export function importConfluenceIncident(reference: string): Promise<{
  incident: IncidentRecord;
  alreadyExisted: boolean;
}> {
  return callResolver('importConfluenceIncident', { reference });
}

export function createManualIncident(input: {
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
}): Promise<IncidentRecord> {
  return callResolver('createManualIncident', input);
}

export function updateIncident(
  id: string,
  patch: Partial<IncidentRecord>
): Promise<IncidentRecord> {
  return callResolver('updateIncident', { id, patch });
}

export function approveIncident(id: string): Promise<IncidentRecord> {
  return callResolver('approveIncident', { id });
}

export function archiveIncident(id: string): Promise<IncidentRecord> {
  return callResolver('archiveIncident', { id });
}

export function deleteIncident(id: string): Promise<{ deleted: boolean; id: string }> {
  return callResolver('deleteIncident', { id });
}

export function loadSyntheticDemoIncidents(): Promise<{
  loadedCount: number;
  incidents: IncidentRecord[];
}> {
  return callResolver('loadSyntheticDemoIncidents');
}

export function clearSyntheticDemoIncidents(): Promise<{ removedCount: number }> {
  return callResolver('clearSyntheticDemoIncidents');
}

export function assessJiraIssue(issueKey?: string): Promise<AssessmentRecord> {
  return callResolver('assessJiraIssue', issueKey ? { issueKey } : {});
}

export function listAssessments(issueKey?: string): Promise<AssessmentRecord[]> {
  return callResolver('listAssessments', issueKey ? { issueKey } : {});
}

export function getLatestAssessmentForIssue(
  issueKey?: string
): Promise<AssessmentRecord | null> {
  return callResolver('getLatestAssessmentForIssue', issueKey ? { issueKey } : {});
}

export function applySafeguardChecklist(payload: {
  issueKey: string;
  assessmentId?: string;
  safeguards: Array<{ title: string; description?: string; sourceIncidentTitle?: string }>;
  confirmCreate: boolean;
}): Promise<AuditRecord> {
  return callResolver('applySafeguardChecklist', payload);
}

export function acknowledgeAssessment(payload: {
  issueKey: string;
  assessmentId: string;
  note?: string;
}): Promise<AuditRecord> {
  return callResolver('acknowledgeAssessment', payload);
}

export function listAuditRecords(issueKey?: string): Promise<AuditRecord[]> {
  return callResolver('listAuditRecords', issueKey ? { issueKey } : {});
}

export function getSettings(): Promise<AppSettings> {
  return callResolver('getSettings');
}

export function saveSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
  return callResolver('saveSettings', settings as Record<string, unknown>);
}

export function runDiagnostics(): Promise<IntegrationDiagnostics> {
  return callResolver('runDiagnostics');
}

export function previewRovoAction(
  actionKey: string,
  params: Record<string, unknown>
): Promise<unknown> {
  return callResolver('previewRovoAction', { actionKey, params });
}
