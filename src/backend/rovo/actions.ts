import { IncidentService } from '../incidents/service.js';
import { evaluateJiraIssueRisk } from '../intelligence/assessor.js';
import { JiraClient } from '../jira/client.js';
import { ConfluenceClient } from '../confluence/client.js';
import { SafeguardService } from '../safeguards/service.js';
import { StorageRepository } from '../storage/repository.js';
import { AppError } from '../utils/validation.js';
import { SAFETY_DISCLAIMER_NO_GUARANTEE, SAFETY_DISCLAIMER_NON_PROBABILITY } from '../../shared/constants/index.js';

export interface RovoActionDeps {
  repo: StorageRepository;
  jira: JiraClient;
  confluence: ConfluenceClient;
  incidents: IncidentService;
  safeguards: SafeguardService;
}

function createDefaultDeps(): RovoActionDeps {
  const repo = new StorageRepository();
  const jira = new JiraClient();
  const confluence = new ConfluenceClient();
  return {
    repo,
    jira,
    confluence,
    incidents: new IncidentService(repo, confluence),
    safeguards: new SafeguardService(repo, jira)
  };
}

function resolveIssueKeyFromPayload(payload: Record<string, any>): string {
  const direct = typeof payload?.issueKey === 'string' ? payload.issueKey.trim() : '';
  if (direct) return direct;
  const ctxKey =
    typeof payload?.context?.jira?.issueKey === 'string'
      ? payload.context.jira.issueKey.trim()
      : '';
  if (ctxKey) return ctxKey;
  throw new AppError(
    'MISSING_ISSUE_KEY',
    'No Jira issueKey was provided and no Jira issue context is active.'
  );
}

function formatActionError(err: unknown) {
  if (err instanceof AppError) {
    return {
      ok: false,
      errorCode: err.code,
      message: err.message
    };
  }
  return {
    ok: false,
    errorCode: 'ACTION_FAILED',
    message: err instanceof Error ? err.message : 'Unexpected error executing ContextGuard action.'
  };
}

export async function findHistoricalIncidentsAction(
  payload: Record<string, any> = {},
  deps: RovoActionDeps = createDefaultDeps()
) {
  try {
    const query = typeof payload.query === 'string' ? payload.query : undefined;
    const component = typeof payload.component === 'string' ? payload.component : undefined;
    const category = typeof payload.category === 'string' ? payload.category : undefined;

    const matches = await deps.incidents.listIncidents({
      query,
      component,
      category,
      status: 'approved'
    });

    return {
      ok: true,
      count: matches.length,
      incidents: matches.slice(0, 10).map((inc) => ({
        id: inc.id,
        title: inc.title,
        affectedService: inc.affectedService,
        affectedComponent: inc.affectedComponent,
        category: inc.category,
        severity: inc.severity,
        failureTrigger: inc.failureTrigger || 'Not documented in source record',
        rootCause: inc.rootCause || 'Not documented in source record',
        preventionMeasures: inc.preventionMeasures,
        technicalKeywords: inc.technicalKeywords,
        originalUrl: inc.originalUrl,
        sourcePageId: inc.sourcePageId,
        isSynthetic: inc.isSynthetic
      })),
      note:
        matches.length === 0
          ? 'No approved historical incidents matched your filter. Absence of matches does not guarantee safety.'
          : 'Only approved historical incidents are returned.'
    };
  } catch (err) {
    return formatActionError(err);
  }
}

export async function assessJiraIssueAction(
  payload: Record<string, any> = {},
  deps: RovoActionDeps = createDefaultDeps()
) {
  try {
    const issueKey = resolveIssueKeyFromPayload(payload);
    const [issue, incidents, settings] = await Promise.all([
      deps.jira.getIssueContext(issueKey),
      deps.repo.listIncidents('approved'),
      deps.repo.getSettings()
    ]);

    const assessment = evaluateJiraIssueRisk(issue, incidents, settings);
    await deps.repo.saveAssessment(assessment);
    await deps.repo.updateSyncMetadata({ lastAssessmentAt: assessment.assessedAt });

    return {
      ok: true,
      assessmentId: assessment.id,
      issueKey: assessment.issueKey,
      issueSummary: assessment.issueSummary,
      outcome: assessment.outcome,
      topMatchStrength: assessment.topMatchStrength,
      explanation: assessment.explanation,
      matches: assessment.matches.map((m) => ({
        incidentTitle: m.incidentTitle,
        matchStrength: m.matchStrength,
        deterministicScore: m.deterministicScore,
        affectedComponent: m.affectedComponent,
        reasonSummary: m.reasonSummary,
        evidence: m.evidence,
        historicalPreventionMeasures: m.historicalPreventionMeasures,
        originalUrl: m.originalUrl,
        isSynthetic: m.isSynthetic
      })),
      suggestedSafeguards: assessment.suggestedSafeguards.map((s) => ({
        title: s.title,
        description: s.description,
        sourceIncidentTitle: s.sourceIncidentTitle
      })),
      disclaimers: [SAFETY_DISCLAIMER_NON_PROBABILITY, SAFETY_DISCLAIMER_NO_GUARANTEE]
    };
  } catch (err) {
    return formatActionError(err);
  }
}

export async function retrieveAssessmentEvidenceAction(
  payload: Record<string, any> = {},
  deps: RovoActionDeps = createDefaultDeps()
) {
  try {
    const issueKey = resolveIssueKeyFromPayload(payload);
    const latest = await deps.repo.getLatestAssessmentForIssue(issueKey);
    if (!latest) {
      return {
        ok: false,
        errorCode: 'NO_ASSESSMENT_FOUND',
        message: `No ContextGuard assessment has been recorded yet for ${issueKey}. Run assess-jira-issue first.`
      };
    }

    return {
      ok: true,
      assessmentId: latest.id,
      issueKey: latest.issueKey,
      assessedAt: latest.assessedAt,
      outcome: latest.outcome,
      topMatchStrength: latest.topMatchStrength,
      explanation: latest.explanation,
      matches: latest.matches,
      missingInformationFlags: latest.missingInformationFlags
    };
  } catch (err) {
    return formatActionError(err);
  }
}

export async function generateSafeguardChecklistAction(
  payload: Record<string, any> = {},
  deps: RovoActionDeps = createDefaultDeps()
) {
  try {
    const issueKey = resolveIssueKeyFromPayload(payload);
    let assessment = await deps.repo.getLatestAssessmentForIssue(issueKey);
    if (!assessment) {
      const [issue, incidents, settings] = await Promise.all([
        deps.jira.getIssueContext(issueKey),
        deps.repo.listIncidents('approved'),
        deps.repo.getSettings()
      ]);
      assessment = evaluateJiraIssueRisk(issue, incidents, settings);
      await deps.repo.saveAssessment(assessment);
    }

    return {
      ok: true,
      issueKey: assessment.issueKey,
      assessmentId: assessment.id,
      outcome: assessment.outcome,
      checklist: assessment.suggestedSafeguards.map((s) => ({
        title: s.title,
        description: s.description,
        origin: s.origin,
        sourceIncidentTitle: s.sourceIncidentTitle
      })),
      confirmationRequired:
        'Subtasks have NOT been created. Present this checklist to the user and obtain explicit confirmation before calling create-safeguard-subtasks.'
    };
  } catch (err) {
    return formatActionError(err);
  }
}

export async function createSafeguardSubtasksAction(
  payload: Record<string, any> = {},
  deps: RovoActionDeps = createDefaultDeps()
) {
  try {
    if (payload?.confirmCreate !== true) {
      return {
        ok: false,
        errorCode: 'CONFIRMATION_REQUIRED',
        message:
          'Refused to create Jira subtasks because confirmCreate is not true. Ask the user to explicitly confirm the safeguard checklist first.'
      };
    }

    const issueKey = resolveIssueKeyFromPayload(payload);
    const rawTitles = typeof payload?.safeguardTitles === 'string' ? payload.safeguardTitles : '';
    const titles = rawTitles
      .split(/[;\n]+/)
      .map((s: string) => s.trim())
      .filter(Boolean);

    if (titles.length === 0) {
      return {
        ok: false,
        errorCode: 'INVALID_INPUT',
        message: 'No safeguardTitles were provided. Provide semicolon-separated safeguard titles.'
      };
    }

    const audit = await deps.safeguards.applySafeguardChecklist({
      issueKey,
      safeguards: titles.map((title: string) => ({ title })),
      confirmCreate: true
    });

    return {
      ok: audit.createdSubtasks.length > 0 && audit.failedSubtasks.length === 0,
      decision: audit.decision,
      issueKey: audit.issueKey,
      auditId: audit.id,
      createdSubtasks: audit.createdSubtasks,
      failedSubtasks: audit.failedSubtasks
    };
  } catch (err) {
    return formatActionError(err);
  }
}
