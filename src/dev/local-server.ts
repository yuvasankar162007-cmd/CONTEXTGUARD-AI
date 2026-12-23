import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConfluenceClient, type ConfluenceApiAdapter } from '../backend/confluence/client.js';
import { IncidentService } from '../backend/incidents/service.js';
import { evaluateJiraIssueRisk } from '../backend/intelligence/assessor.js';
import { JiraClient, type JiraApiAdapter } from '../backend/jira/client.js';
import {
  assessJiraIssueAction,
  findHistoricalIncidentsAction,
  generateSafeguardChecklistAction,
  retrieveAssessmentEvidenceAction
} from '../backend/rovo/actions.js';
import { SafeguardService } from '../backend/safeguards/service.js';
import { createInMemoryKvsAdapter, StorageRepository } from '../backend/storage/repository.js';
import { AppError } from '../backend/utils/validation.js';
import type {
  AssessmentRecord,
  DashboardOverview,
  IntegrationDiagnostics,
  RecentActivityItem,
  ResolverResponse
} from '../shared/types/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../src/frontend/dist');
const PORT = Number(process.env.PORT || 4173);

const SYNTHETIC_JIRA_ISSUES: Record<string, any> = {
  'PAY-142': {
    id: '10142',
    key: 'PAY-142',
    self: 'https://sandbox.local/rest/api/3/issue/10142',
    fields: {
      summary: 'Implement automatic payment retry functionality on 504 timeouts',
      description:
        'Add automatic HTTP retry loop in Billing Service when Payment Gateway returns 504 gateway timeouts so checkout charges are not dropped.',
      issuetype: { name: 'Story' },
      project: { key: 'PAY', name: 'Billing & Checkout' },
      components: [{ name: 'Payment Gateway' }],
      labels: ['retry', 'payments'],
      priority: { name: 'High' },
      status: { name: 'In Progress' },
      updated: '2026-02-15T09:30:00.000Z'
    }
  },
  'ORD-208': {
    id: '10208',
    key: 'ORD-208',
    self: 'https://sandbox.local/rest/api/3/issue/10208',
    fields: {
      summary: 'Add non-null tracking column to Orders database table',
      description:
        'Run schema migration adding fulfillment_tier column with default value on orders PostgreSQL table during release.',
      issuetype: { name: 'Task' },
      project: { key: 'ORD', name: 'Order Management' },
      components: [{ name: 'Orders Database' }],
      labels: ['migration', 'postgres'],
      priority: { name: 'Medium' },
      status: { name: 'To Do' },
      updated: '2026-02-16T11:00:00.000Z'
    }
  },
  'UI-45': {
    id: '10045',
    key: 'UI-45',
    self: 'https://sandbox.local/rest/api/3/issue/10045',
    fields: {
      summary: 'Adjust marketing hero typography spacing on mobile viewports',
      description:
        'Update CSS margin and line-height tokens inside the public landing page hero banner for narrow viewports.',
      issuetype: { name: 'Task' },
      project: { key: 'UI', name: 'Public Website' },
      components: [{ name: 'Public Landing Page' }],
      labels: ['css', 'responsive'],
      priority: { name: 'Low' },
      status: { name: 'In Review' },
      updated: '2026-02-14T14:20:00.000Z'
    }
  }
};

const SYNTHETIC_CONFLUENCE_PAGES: Record<string, any> = {
  '554433': {
    id: '554433',
    spaceId: 'ENG',
    title: 'SYNTHETIC DEMO: INC-204 Duplicate Payment Charges on Gateway Timeout Retry',
    _links: {
      base: 'https://sandbox.local/wiki',
      webui: '/spaces/ENG/pages/554433'
    },
    body: {
      storage: {
        value: `
          <p><strong>Affected Service:</strong> Billing &amp; Checkout Service</p>
          <p><strong>Affected Component:</strong> Payment Gateway</p>
          <p><strong>Category:</strong> Concurrency &amp; Idempotency</p>
          <p><strong>Severity:</strong> Critical</p>
          <h2>Failure Trigger</h2>
          <p>Automatic retry loop executed on 504 gateway timeout without persisting an idempotency key.</p>
          <h2>Root Cause</h2>
          <p>Retry worker re-dispatched charge requests after downstream processor already committed the original transaction.</p>
          <h2>Impact</h2>
          <p>Customers charged twice during intermittent gateway latency spikes.</p>
          <h2>Detection Method</h2>
          <p>Merchant ledger reconciliation mismatch alert.</p>
          <h2>Resolution</h2>
          <p>Enforced deterministic Idempotency-Key persistence before retry dispatch.</p>
          <h2>Prevention Measures</h2>
          <ul>
            <li>Enforce deterministic idempotency key generation before any payment retry</li>
            <li>Cap retry attempts with jittered exponential backoff</li>
            <li>Add integration test simulating 504 timeout after charge commit</li>
          </ul>
          <p><strong>Technical Keywords:</strong> payment, retry, idempotency, duplicate, timeout</p>
        `
      }
    }
  },
  '554434': {
    id: '554434',
    spaceId: 'ENG',
    title: 'SYNTHETIC DEMO: INC-209 Webhook Replay Without Signature Nonce Check',
    _links: {
      base: 'https://sandbox.local/wiki',
      webui: '/spaces/ENG/pages/554434'
    },
    body: {
      storage: {
        value: `
          <p><strong>Affected Service:</strong> Webhook Ingestion API</p>
          <p><strong>Affected Component:</strong> Webhook Verifier</p>
          <p><strong>Category:</strong> Authentication &amp; Authorization</p>
          <p><strong>Severity:</strong> High</p>
          <h2>Impact</h2>
          <p>Duplicate webhook event processing for delayed deliveries.</p>
          <p><em>Note: Root Cause and Prevention Measures intentionally omitted in this fixture to demonstrate non-fabrication behavior.</em></p>
        `
      }
    }
  }
};

let subtaskCounter = 500;

const localConfluenceAdapter: ConfluenceApiAdapter = {
  async requestConfluenceAsUser(url: any) {
    const urlStr = typeof url === 'string' ? url : String(url?.value ?? url);
    if (urlStr.includes('/wiki/api/v2/pages?limit=1')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ results: Object.values(SYNTHETIC_CONFLUENCE_PAGES) }),
        text: async () => ''
      };
    }
    const pageMatch = urlStr.match(/\/wiki\/api\/v2\/pages\/(\d+)/);
    if (pageMatch && SYNTHETIC_CONFLUENCE_PAGES[pageMatch[1]]) {
      return {
        ok: true,
        status: 200,
        json: async () => SYNTHETIC_CONFLUENCE_PAGES[pageMatch[1]],
        text: async () => ''
      };
    }
    return {
      ok: false,
      status: 404,
      json: async () => ({}),
      text: async () => 'Synthetic Confluence fixture not found. Try page ID 554433 or 554434.'
    };
  }
};

const localJiraAdapter: JiraApiAdapter = {
  async requestJiraAsUser(url: any, init?: any) {
    const urlStr = typeof url === 'string' ? url : String(url?.value ?? url);
    if (urlStr.includes('/rest/api/3/myself')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ displayName: 'Local Sandbox Developer (Synthetic Jira Fixture)' }),
        text: async () => ''
      };
    }
    if (urlStr.includes('/rest/api/3/mypermissions')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ permissions: { CREATE_ISSUES: { havePermission: true } } }),
        text: async () => ''
      };
    }
    if (urlStr.includes('/rest/api/3/issue/createmeta/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ issueTypes: [{ id: '10005', name: 'Sub-task', subtask: true }] }),
        text: async () => ''
      };
    }
    if (urlStr.includes('/rest/api/3/search/jql')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          issues: urlStr.includes('PAY')
            ? [
                {
                  key: 'PAY-140',
                  fields: {
                    summary: 'Investigate intermittent 504 gateway timeout spikes',
                    status: { name: 'Open' },
                    issuetype: { name: 'Bug' }
                  }
                }
              ]
            : []
        }),
        text: async () => ''
      };
    }
    const issueMatch = urlStr.match(/\/rest\/api\/3\/issue\/([A-Z0-9_]+-\d+)/i);
    if (issueMatch && (!init?.method || init.method === 'GET')) {
      const key = issueMatch[1].toUpperCase();
      if (SYNTHETIC_JIRA_ISSUES[key]) {
        return {
          ok: true,
          status: 200,
          json: async () => SYNTHETIC_JIRA_ISSUES[key],
          text: async () => ''
        };
      }
      return {
        ok: false,
        status: 404,
        json: async () => ({}),
        text: async () => `Sandbox issue ${key} not found. Available sample keys: PAY-142, ORD-208, UI-45.`
      };
    }
    if (urlStr.includes('/rest/api/3/issue') && init?.method === 'POST') {
      subtaskCounter += 1;
      const body = JSON.parse(init.body || '{}');
      const projectKey = body?.fields?.project?.key || 'PAY';
      const createdKey = `${projectKey}-${subtaskCounter}`;
      return {
        ok: true,
        status: 201,
        json: async () => ({
          id: String(20000 + subtaskCounter),
          key: createdKey,
          self: `https://sandbox.local/rest/api/3/issue/${20000 + subtaskCounter}`
        }),
        text: async () => ''
      };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => 'Not found' };
  }
};

const repo = new StorageRepository(createInMemoryKvsAdapter());
const jira = new JiraClient(localJiraAdapter);
const confluence = new ConfluenceClient(localConfluenceAdapter);
const incidentService = new IncidentService(repo, confluence);
const safeguardService = new SafeguardService(repo, jira);
const rovoDeps = { repo, jira, confluence, incidents: incidentService, safeguards: safeguardService };

function ok<T>(data: T): ResolverResponse<T> {
  return { ok: true, data };
}

function fail<T = never>(err: unknown): ResolverResponse<T> {
  if (err instanceof AppError) {
    return { ok: false, error: { code: err.code, message: err.message, details: err.details } };
  }
  return {
    ok: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: err instanceof Error ? err.message : 'Unexpected local server error.'
    }
  };
}

async function dispatchResolver(fnName: string, payload: Record<string, any>): Promise<ResolverResponse<any>> {
  try {
    switch (fnName) {
      case 'getDashboardOverview': {
        const [incidents, assessments, audits, syncMetadata] = await Promise.all([
          repo.listIncidents(),
          repo.listAssessments(),
          repo.listAuditRecords(),
          repo.getSyncMetadata()
        ]);
        const auditedIds = new Set(audits.map((a) => a.assessmentId));
        const activities: RecentActivityItem[] = [
          ...assessments.slice(0, 6).map((a) => ({
            id: `act-${a.id}`,
            type: 'assessment' as const,
            title: `Assessed ${a.issueKey}: ${a.outcome}`,
            subtitle: `${a.matches.length} matched incident(s) • ${a.topMatchStrength}`,
            timestamp: a.assessedAt,
            issueKey: a.issueKey
          })),
          ...audits.slice(0, 6).map((audit) => ({
            id: `act-${audit.id}`,
            type: 'subtask-created' as const,
            title:
              audit.createdSubtasks.length > 0
                ? `Created ${audit.createdSubtasks.length} safeguard subtask(s) on ${audit.issueKey}`
                : `Recorded safeguard review on ${audit.issueKey}`,
            subtitle: `Decision: ${audit.decision}`,
            timestamp: audit.createdAt,
            issueKey: audit.issueKey
          })),
          ...incidents.slice(0, 6).map((inc) => ({
            id: `act-${inc.id}`,
            type: (inc.status === 'approved' ? 'incident-approved' : 'incident-import') as 'incident-approved' | 'incident-import',
            title: `${inc.status === 'approved' ? 'Approved' : 'Indexed'} incident: ${inc.title}`,
            subtitle: `${inc.affectedComponent} • Source ${inc.sourcePageId}`,
            timestamp: inc.updatedAt
          }))
        ].sort((a, b) => b.timestamp.localeCompare(a.timestamp));

        const overview: DashboardOverview = {
          totalIndexedIncidents: incidents.length,
          approvedIncidents: incidents.filter((i) => i.status === 'approved').length,
          draftIncidents: incidents.filter((i) => i.status === 'draft').length,
          totalAssessments: assessments.length,
          relevantHistoricalMatches: assessments.filter((a) => a.matches.length > 0).length,
          pendingPreventionReviews: assessments.filter(
            (a) => a.outcome === 'REVIEW REQUIRED' && !auditedIds.has(a.id)
          ).length,
          totalSubtasksCreated: audits.reduce((s, a) => s + a.createdSubtasks.length, 0),
          recentActivities: activities.slice(0, 10),
          recentIncidents: incidents.slice(0, 5),
          syncMetadata: {
            ...syncMetadata,
            importedPageCount: incidents.filter((i) => !i.isSynthetic).length,
            syntheticIncidentCount: incidents.filter((i) => i.isSynthetic).length
          }
        };
        return ok(overview);
      }
      case 'listIncidents':
        return ok(await incidentService.listIncidents(payload));
      case 'importConfluenceIncident':
        return ok(await incidentService.importFromConfluence(String(payload.reference ?? '')));
      case 'createManualIncident':
        return ok(await incidentService.createManualIncident(payload as any));
      case 'updateIncident':
        return ok(await incidentService.updateIncident(payload.id, payload.patch ?? {}));
      case 'approveIncident':
        return ok(await incidentService.approveIncident(payload.id));
      case 'archiveIncident':
        return ok(await incidentService.archiveIncident(payload.id));
      case 'deleteIncident':
        await incidentService.deleteIncident(payload.id);
        return ok({ deleted: true, id: payload.id });
      case 'loadSyntheticDemoIncidents':
        return ok(await incidentService.loadSyntheticDemoIncidents());
      case 'clearSyntheticDemoIncidents':
        return ok({ removedCount: await incidentService.clearSyntheticDemoIncidents() });
      case 'assessJiraIssue': {
        const [issue, incidents, settings] = await Promise.all([
          jira.getIssueContext(String(payload.issueKey || 'PAY-142')),
          repo.listIncidents('approved'),
          repo.getSettings()
        ]);
        const assessment: AssessmentRecord = evaluateJiraIssueRisk(issue, incidents, settings);
        await repo.saveAssessment(assessment);
        await repo.updateSyncMetadata({ lastAssessmentAt: assessment.assessedAt });
        return ok(assessment);
      }
      case 'listAssessments':
        return ok(await repo.listAssessments(payload.issueKey));
      case 'getLatestAssessmentForIssue':
        return ok((await repo.getLatestAssessmentForIssue(String(payload.issueKey || 'PAY-142'))) ?? null);
      case 'applySafeguardChecklist':
        return ok(await safeguardService.applySafeguardChecklist(payload as any));
      case 'acknowledgeAssessment':
        return ok(await safeguardService.acknowledgeWithoutSubtasks(payload.issueKey, payload.assessmentId, payload.note));
      case 'listAuditRecords':
        return ok(await repo.listAuditRecords(payload.issueKey));
      case 'getSettings':
        return ok(await repo.getSettings());
      case 'saveSettings':
        return ok(await repo.saveSettings(payload));
      case 'runDiagnostics': {
        const [jiraDiag, confDiag] = await Promise.all([
          jira.checkConnection(),
          confluence.checkConnection()
        ]);
        const diag: IntegrationDiagnostics = {
          jiraConnected: jiraDiag.connected,
          jiraMessage: `[LOCAL SANDBOX] ${jiraDiag.message} Available sample keys: PAY-142, ORD-208, UI-45.`,
          confluenceConnected: confDiag.connected,
          confluenceMessage: `[LOCAL SANDBOX] ${confDiag.message} Available sample page IDs: 554433, 554434.`,
          teamworkGraphStatus: 'not-configured',
          teamworkGraphMessage: 'Teamwork Graph integration is optional and not configured.',
          checkedAt: new Date().toISOString()
        };
        return ok(diag);
      }
      case 'previewRovoAction': {
        const { actionKey, params } = payload;
        if (actionKey === 'find-historical-incidents') return ok(await findHistoricalIncidentsAction(params ?? {}, rovoDeps));
        if (actionKey === 'assess-jira-issue') return ok(await assessJiraIssueAction(params ?? {}, rovoDeps));
        if (actionKey === 'retrieve-assessment-evidence') return ok(await retrieveAssessmentEvidenceAction(params ?? {}, rovoDeps));
        if (actionKey === 'generate-safeguard-checklist') return ok(await generateSafeguardChecklistAction(params ?? {}, rovoDeps));
        throw new AppError('UNKNOWN_ROVO_ACTION', `Unsupported action "${actionKey}".`);
      }
      default:
        throw new AppError('UNKNOWN_RESOLVER', `Unknown local resolver "${fnName}".`, 404);
    }
  } catch (err) {
    return fail(err);
  }
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  if (req.method === 'POST' && reqUrl.pathname.startsWith('/__local/invoke/')) {
    const fnName = reqUrl.pathname.replace('/__local/invoke/', '');
    let rawBody = '';
    req.on('data', (chunk) => {
      rawBody += chunk;
    });
    req.on('end', async () => {
      let payload: Record<string, any> = {};
      try {
        payload = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        payload = {};
      }
      const result = await dispatchResolver(fnName, payload);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(result));
    });
    return;
  }

  const safePath = reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname;
  const resolved = path.normalize(path.join(DIST_DIR, safePath));
  if (!resolved.startsWith(DIST_DIR) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    const indexHtml = path.join(DIST_DIR, 'index.html');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(indexHtml).pipe(res);
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(resolved).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`ContextGuard AI Local Evaluation Server running at http://127.0.0.1:${PORT}`);
  console.log('Sample Jira issues: PAY-142, ORD-208, UI-45 | Sample Confluence pages: 554433, 554434');
});
