import Resolver from '@forge/resolver';
import {
  AssessmentRecord,
  DashboardOverview,
  IntegrationDiagnostics,
  RecentActivityItem,
  ResolverResponse
} from '../../shared/types/index.js';
import { ConfluenceClient } from '../confluence/client.js';
import { IncidentService } from '../incidents/service.js';
import { evaluateJiraIssueRisk } from '../intelligence/assessor.js';
import { JiraClient } from '../jira/client.js';
import {
  assessJiraIssueAction,
  findHistoricalIncidentsAction,
  generateSafeguardChecklistAction,
  retrieveAssessmentEvidenceAction
} from '../rovo/actions.js';
import { SafeguardService } from '../safeguards/service.js';
import { StorageRepository } from '../storage/repository.js';
import { AppError } from '../utils/validation.js';

function ok<T>(data: T): ResolverResponse<T> {
  return { ok: true, data };
}

function fail<T = never>(err: unknown): ResolverResponse<T> {
  if (err instanceof AppError) {
    return {
      ok: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details
      }
    };
  }
  return {
    ok: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: err instanceof Error ? err.message : 'An unexpected error occurred.'
    }
  };
}

export function createResolverHandler() {
  const resolver = new Resolver();
  const repo = new StorageRepository();
  const jira = new JiraClient();
  const confluence = new ConfluenceClient();
  const incidentService = new IncidentService(repo, confluence);
  const safeguardService = new SafeguardService(repo, jira);

  const deps = {
    repo,
    jira,
    confluence,
    incidents: incidentService,
    safeguards: safeguardService
  };

  resolver.define('getContextInfo', async (req) => {
    try {
      const ext = (req.context as any)?.extension ?? {};
      return ok({
        moduleKey: String((req.context as any)?.moduleKey ?? ext.type ?? 'contextguard-global-page'),
        issueKey: ext.issue?.key ? String(ext.issue.key) : undefined,
        issueId: ext.issue?.id ? String(ext.issue.id) : undefined,
        projectKey: ext.project?.key ? String(ext.project.key) : undefined,
        accountId: (req.context as any)?.accountId ? String((req.context as any).accountId) : undefined
      });
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('getDashboardOverview', async () => {
    try {
      const [incidents, assessments, audits, syncMetadata] = await Promise.all([
        repo.listIncidents(),
        repo.listAssessments(),
        repo.listAuditRecords(),
        repo.getSyncMetadata()
      ]);

      const approvedIncidents = incidents.filter((i) => i.status === 'approved').length;
      const draftIncidents = incidents.filter((i) => i.status === 'draft').length;
      const relevantHistoricalMatches = assessments.filter((a) => a.matches.length > 0).length;

      const auditedAssessmentIds = new Set(audits.map((a) => a.assessmentId));
      const pendingPreventionReviews = assessments.filter(
        (a) => a.outcome === 'REVIEW REQUIRED' && !auditedAssessmentIds.has(a.id)
      ).length;

      const totalSubtasksCreated = audits.reduce(
        (sum, audit) => sum + audit.createdSubtasks.length,
        0
      );

      const activities: RecentActivityItem[] = [];
      for (const a of assessments.slice(0, 8)) {
        activities.push({
          id: `act-${a.id}`,
          type: 'assessment',
          title: `Assessed ${a.issueKey}: ${a.outcome}`,
          subtitle: `${a.matches.length} matched incident(s) • ${a.topMatchStrength}`,
          timestamp: a.assessedAt,
          issueKey: a.issueKey
        });
      }
      for (const audit of audits.slice(0, 8)) {
        activities.push({
          id: `act-${audit.id}`,
          type: 'subtask-created',
          title:
            audit.createdSubtasks.length > 0
              ? `Created ${audit.createdSubtasks.length} safeguard subtask(s) on ${audit.issueKey}`
              : `Recorded safeguard review on ${audit.issueKey}`,
          subtitle: `Decision: ${audit.decision}`,
          timestamp: audit.createdAt,
          issueKey: audit.issueKey
        });
      }
      for (const inc of incidents.slice(0, 8)) {
        activities.push({
          id: `act-${inc.id}`,
          type: inc.status === 'approved' ? 'incident-approved' : 'incident-import',
          title: `${inc.status === 'approved' ? 'Approved' : 'Indexed'} incident: ${inc.title}`,
          subtitle: `${inc.affectedComponent} • Source ${inc.sourcePageId}`,
          timestamp: inc.updatedAt
        });
      }

      activities.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

      const overview: DashboardOverview = {
        totalIndexedIncidents: incidents.length,
        approvedIncidents,
        draftIncidents,
        totalAssessments: assessments.length,
        relevantHistoricalMatches,
        pendingPreventionReviews,
        totalSubtasksCreated,
        recentActivities: activities.slice(0, 10),
        recentIncidents: incidents.slice(0, 5),
        syncMetadata: {
          ...syncMetadata,
          importedPageCount: incidents.filter((i) => !i.isSynthetic).length,
          syntheticIncidentCount: incidents.filter((i) => i.isSynthetic).length
        }
      };

      return ok(overview);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('listIncidents', async (req) => {
    try {
      const payload = (req.payload ?? {}) as Record<string, any>;
      const list = await incidentService.listIncidents({
        query: payload.query,
        component: payload.component,
        category: payload.category,
        status: payload.status
      });
      return ok(list);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('importConfluenceIncident', async (req) => {
    try {
      const reference = String((req.payload as any)?.reference ?? '');
      const result = await incidentService.importFromConfluence(reference);
      return ok(result);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('createManualIncident', async (req) => {
    try {
      const result = await incidentService.createManualIncident((req.payload ?? {}) as any);
      return ok(result);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('updateIncident', async (req) => {
    try {
      const { id, patch } = (req.payload ?? {}) as { id: string; patch: Record<string, any> };
      const updated = await incidentService.updateIncident(id, patch ?? {});
      return ok(updated);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('approveIncident', async (req) => {
    try {
      const id = String((req.payload as any)?.id ?? '');
      const updated = await incidentService.approveIncident(id);
      return ok(updated);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('archiveIncident', async (req) => {
    try {
      const id = String((req.payload as any)?.id ?? '');
      const updated = await incidentService.archiveIncident(id);
      return ok(updated);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('deleteIncident', async (req) => {
    try {
      const id = String((req.payload as any)?.id ?? '');
      await incidentService.deleteIncident(id);
      return ok({ deleted: true, id });
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('loadSyntheticDemoIncidents', async () => {
    try {
      const res = await incidentService.loadSyntheticDemoIncidents();
      return ok(res);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('clearSyntheticDemoIncidents', async () => {
    try {
      const removedCount = await incidentService.clearSyntheticDemoIncidents();
      return ok({ removedCount });
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('assessJiraIssue', async (req) => {
    try {
      const payloadKey = (req.payload as any)?.issueKey;
      const contextKey = (req.context as any)?.extension?.issue?.key;
      const issueKey = String(payloadKey || contextKey || '');
      const [issue, incidents, settings] = await Promise.all([
        jira.getIssueContext(issueKey),
        repo.listIncidents('approved'),
        repo.getSettings()
      ]);

      const assessment: AssessmentRecord = evaluateJiraIssueRisk(issue, incidents, settings);
      await repo.saveAssessment(assessment);
      await repo.updateSyncMetadata({ lastAssessmentAt: assessment.assessedAt });
      return ok(assessment);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('listAssessments', async (req) => {
    try {
      const issueKey = (req.payload as any)?.issueKey;
      const list = await repo.listAssessments(issueKey);
      return ok(list);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('getLatestAssessmentForIssue', async (req) => {
    try {
      const payloadKey = (req.payload as any)?.issueKey;
      const contextKey = (req.context as any)?.extension?.issue?.key;
      const issueKey = String(payloadKey || contextKey || '');
      if (!issueKey) {
        return ok(null);
      }
      const latest = await repo.getLatestAssessmentForIssue(issueKey);
      return ok(latest ?? null);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('applySafeguardChecklist', async (req) => {
    try {
      const payload = (req.payload ?? {}) as any;
      const contextKey = (req.context as any)?.extension?.issue?.key;
      const audit = await safeguardService.applySafeguardChecklist({
        issueKey: payload.issueKey || contextKey,
        assessmentId: payload.assessmentId,
        safeguards: payload.safeguards,
        confirmCreate: Boolean(payload.confirmCreate)
      });
      return ok(audit);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('acknowledgeAssessment', async (req) => {
    try {
      const { issueKey, assessmentId, note } = (req.payload ?? {}) as any;
      const audit = await safeguardService.acknowledgeWithoutSubtasks(issueKey, assessmentId, note);
      return ok(audit);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('listAuditRecords', async (req) => {
    try {
      const issueKey = (req.payload as any)?.issueKey;
      const list = await repo.listAuditRecords(issueKey);
      return ok(list);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('getSettings', async () => {
    try {
      const settings = await repo.getSettings();
      return ok(settings);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('saveSettings', async (req) => {
    try {
      const saved = await repo.saveSettings((req.payload ?? {}) as any);
      return ok(saved);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('runDiagnostics', async () => {
    try {
      const [jiraDiag, confluenceDiag] = await Promise.all([
        jira.checkConnection(),
        confluence.checkConnection()
      ]);

      const diagnostics: IntegrationDiagnostics = {
        jiraConnected: jiraDiag.connected,
        jiraMessage: jiraDiag.message,
        confluenceConnected: confluenceDiag.connected,
        confluenceMessage: confluenceDiag.message,
        teamworkGraphStatus: 'not-configured',
        teamworkGraphMessage:
          'Teamwork Graph integration is optional and not enabled in this manifest. Granular Teamwork Graph scopes (read:graph:issue:jira, read:graph:page:confluence) require site-level Teamwork Graph availability.',
        checkedAt: new Date().toISOString()
      };
      return ok(diagnostics);
    } catch (err) {
      return fail(err);
    }
  });

  resolver.define('previewRovoAction', async (req) => {
    try {
      const { actionKey, params } = (req.payload ?? {}) as {
        actionKey: string;
        params?: Record<string, any>;
      };
      switch (actionKey) {
        case 'find-historical-incidents':
          return ok(await findHistoricalIncidentsAction(params ?? {}, deps));
        case 'assess-jira-issue':
          return ok(await assessJiraIssueAction(params ?? {}, deps));
        case 'retrieve-assessment-evidence':
          return ok(await retrieveAssessmentEvidenceAction(params ?? {}, deps));
        case 'generate-safeguard-checklist':
          return ok(await generateSafeguardChecklistAction(params ?? {}, deps));
        default:
          throw new AppError(
            'UNKNOWN_ROVO_ACTION',
            `Action "${actionKey}" is not available for read-only preview.`
          );
      }
    } catch (err) {
      return fail(err);
    }
  });

  return resolver.getDefinitions();
}
