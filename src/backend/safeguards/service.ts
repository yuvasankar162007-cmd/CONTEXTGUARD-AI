import { randomUUID } from 'node:crypto';
import {
  AuditRecord,
  CreatedSubtaskResult,
  FailedSubtaskResult,
  SafeguardItem
} from '../../shared/types/index.js';
import { JiraClient } from '../jira/client.js';
import { StorageRepository } from '../storage/repository.js';
import { AppError, sanitizeString, validateJiraIssueKey } from '../utils/validation.js';

export interface ApplySafeguardsInput {
  issueKey: string;
  assessmentId?: string;
  safeguards: Array<{
    title: string;
    description?: string;
    sourceIncidentTitle?: string;
  }>;
  confirmCreate: boolean;
}

export class SafeguardService {
  private readonly repo: StorageRepository;
  private readonly jira: JiraClient;

  constructor(repo: StorageRepository, jira: JiraClient) {
    this.repo = repo;
    this.jira = jira;
  }

  async applySafeguardChecklist(input: ApplySafeguardsInput): Promise<AuditRecord> {
    if (input.confirmCreate !== true) {
      throw new AppError(
        'CONFIRMATION_REQUIRED',
        'Explicit user confirmation is required before creating Jira subtasks.'
      );
    }

    const issueKey = validateJiraIssueKey(input.issueKey);
    const cleanedSafeguards = (input.safeguards ?? [])
      .map((item) => ({
        title: sanitizeString(item.title, 220),
        description: sanitizeString(item.description, 1000),
        sourceIncidentTitle: sanitizeString(item.sourceIncidentTitle, 200)
      }))
      .filter((item) => item.title.length > 0);

    if (cleanedSafeguards.length === 0) {
      throw new AppError(
        'INVALID_INPUT',
        'Select or enter at least one safeguard item before creating Jira subtasks.'
      );
    }

    // Verify user permission before performing any Jira write operation
    const hasPermission = await this.jira.verifyCreateIssuePermission(issueKey);
    if (!hasPermission) {
      throw new AppError(
        'JIRA_PERMISSION_DENIED',
        `Current user lacks CREATE_ISSUES permission on ${issueKey}. No subtasks were created.`,
        403
      );
    }

    const issueContext = await this.jira.getIssueContext(issueKey);
    const subtaskType = await this.jira.resolveSubtaskIssueTypeId(issueContext.projectKey);

    const assessment = input.assessmentId
      ? await this.repo.getAssessment(input.assessmentId)
      : await this.repo.getLatestAssessmentForIssue(issueKey);

    const createdSubtasks: CreatedSubtaskResult[] = [];
    const failedSubtasks: FailedSubtaskResult[] = [];

    for (const item of cleanedSafeguards) {
      const summary = `[Safeguard] ${item.title}`.slice(0, 240);
      const descriptionLines = [
        `ContextGuard AI preventive safeguard for ${issueKey}.`,
        item.description ? `Details: ${item.description}` : '',
        item.sourceIncidentTitle
          ? `Related historical incident: ${item.sourceIncidentTitle}`
          : '',
        assessment
          ? `Assessment outcome: ${assessment.outcome} (${assessment.assessedAt})`
          : ''
      ].filter(Boolean);

      try {
        const created = await this.jira.createSubtask({
          parentIssueKey: issueKey,
          projectKey: issueContext.projectKey,
          summary,
          description: descriptionLines.join('\n\n'),
          subtaskIssueType: subtaskType
        });
        createdSubtasks.push(created);
      } catch (err) {
        failedSubtasks.push({
          summary,
          error: err instanceof Error ? err.message : 'Failed to create Jira subtask.'
        });
      }
    }

    const now = new Date().toISOString();
    const auditRecord: AuditRecord = {
      id: `audit-${randomUUID()}`,
      assessmentId: assessment?.id ?? 'direct-safeguard',
      issueKey,
      matchedIncidentIds: assessment?.matches.map((m) => m.incidentId) ?? [],
      matchedIncidentTitles: assessment?.matches.map((m) => m.incidentTitle) ?? [],
      assessmentDate: assessment?.assessedAt ?? now,
      supportingEvidence: assessment?.explanation.supportingEvidence ?? [],
      recommendedSafeguards: cleanedSafeguards.map((s) => s.title),
      decision:
        failedSubtasks.length > 0 ? 'partial-failure' : 'approved-subtasks',
      createdSubtasks,
      failedSubtasks,
      createdAt: now
    };

    await this.repo.saveAuditRecord(auditRecord);
    if (createdSubtasks.length > 0) {
      await this.repo.updateSyncMetadata({ lastSubtaskCreationAt: now });
    }

    return auditRecord;
  }

  async acknowledgeWithoutSubtasks(
    issueKey: string,
    assessmentId: string,
    note?: string
  ): Promise<AuditRecord> {
    const validatedKey = validateJiraIssueKey(issueKey);
    const assessment = await this.repo.getAssessment(assessmentId);
    if (!assessment) {
      throw new AppError('ASSESSMENT_NOT_FOUND', `Assessment "${assessmentId}" not found.`, 404);
    }

    const now = new Date().toISOString();
    const auditRecord: AuditRecord = {
      id: `audit-${randomUUID()}`,
      assessmentId: assessment.id,
      issueKey: validatedKey,
      matchedIncidentIds: assessment.matches.map((m) => m.incidentId),
      matchedIncidentTitles: assessment.matches.map((m) => m.incidentTitle),
      assessmentDate: assessment.assessedAt,
      supportingEvidence: [
        ...assessment.explanation.supportingEvidence,
        ...(note ? [`Reviewer note: ${sanitizeString(note, 500)}`] : [])
      ],
      recommendedSafeguards: assessment.suggestedSafeguards.map((s: SafeguardItem) => s.title),
      decision: 'acknowledged-no-subtasks',
      createdSubtasks: [],
      failedSubtasks: [],
      createdAt: now
    };

    await this.repo.saveAuditRecord(auditRecord);
    return auditRecord;
  }
}
