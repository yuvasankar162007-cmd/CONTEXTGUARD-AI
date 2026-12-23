import { describe, expect, it } from 'vitest';
import { ConfluenceClient } from '../../src/backend/confluence/client.js';
import { IncidentService } from '../../src/backend/incidents/service.js';
import { JiraClient, type JiraApiAdapter } from '../../src/backend/jira/client.js';
import {
  assessJiraIssueAction,
  createSafeguardSubtasksAction,
  findHistoricalIncidentsAction,
  generateSafeguardChecklistAction,
  retrieveAssessmentEvidenceAction
} from '../../src/backend/rovo/actions.js';
import { SafeguardService } from '../../src/backend/safeguards/service.js';
import { createInMemoryKvsAdapter, StorageRepository } from '../../src/backend/storage/repository.js';

describe('Rovo Agent Actions (Mocked Adapters)', () => {
  function setupDeps() {
    const repo = new StorageRepository(createInMemoryKvsAdapter());
    const confluence = new ConfluenceClient({
      requestConfluenceAsUser: async () => ({
        ok: false,
        status: 404,
        json: async () => ({}),
        text: async () => ''
      })
    });
    const jiraAdapter: JiraApiAdapter = {
      requestJiraAsUser: async (url: any, init?: any) => {
        const s = typeof url === 'string' ? url : String(url?.value ?? url);
        if (s.includes('/rest/api/3/issue/PAY-142')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: '10142',
              key: 'PAY-142',
              self: 'https://acme.atlassian.net/rest/api/3/issue/10142',
              fields: {
                summary: 'Implement automatic payment retry',
                description: 'Add payment retry on 504 timeout in Billing Service.',
                issuetype: { name: 'Story' },
                project: { key: 'PAY', name: 'Billing' },
                components: [{ name: 'Payment Gateway' }],
                labels: ['retry', 'idempotency'],
                priority: { name: 'High' },
                status: { name: 'To Do' },
                updated: '2026-02-01T00:00:00.000Z'
              }
            }),
            text: async () => ''
          };
        }
        if (s.includes('/rest/api/3/search/jql')) {
          return { ok: true, status: 200, json: async () => ({ issues: [] }), text: async () => '' };
        }
        if (s.includes('/rest/api/3/mypermissions')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ permissions: { CREATE_ISSUES: { havePermission: true } } }),
            text: async () => ''
          };
        }
        if (s.includes('/rest/api/3/issue/createmeta/')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ issueTypes: [{ id: '10005', name: 'Subtask', subtask: true }] }),
            text: async () => ''
          };
        }
        if (s.includes('/rest/api/3/issue') && init?.method === 'POST') {
          return {
            ok: true,
            status: 201,
            json: async () => ({ id: '999', key: 'PAY-999' }),
            text: async () => ''
          };
        }
        return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
      }
    };
    const jira = new JiraClient(jiraAdapter);
    const incidents = new IncidentService(repo, confluence);
    const safeguards = new SafeguardService(repo, jira);
    return { repo, jira, confluence, incidents, safeguards };
  }

  it('supports full read-only Rovo investigation and enforces confirmation before write', async () => {
    const deps = setupDeps();

    await deps.incidents.createManualIncident({
      title: 'Payment Retry Duplicate Charge',
      affectedService: 'Billing Service',
      affectedComponent: 'Payment Gateway',
      category: 'Concurrency & Idempotency',
      severity: 'critical',
      failureTrigger: 'Retry loop on 504 timeout without idempotency key',
      rootCause: 'Missing idempotency check',
      preventionMeasures: ['Enforce idempotency key before retry'],
      technicalKeywords: ['payment', 'retry', 'idempotency'],
      approveImmediately: true
    });

    const found = await findHistoricalIncidentsAction({ query: 'idempotency' }, deps);
    expect(found.ok).toBe(true);
    expect((found as any).count).toBe(1);

    const assessed = await assessJiraIssueAction(
      { context: { jira: { issueKey: 'PAY-142' } } },
      deps
    );
    expect(assessed.ok).toBe(true);
    expect((assessed as any).outcome).toBe('REVIEW REQUIRED');

    const evidence = await retrieveAssessmentEvidenceAction({ issueKey: 'PAY-142' }, deps);
    expect(evidence.ok).toBe(true);
    expect((evidence as any).matches).toHaveLength(1);

    const checklist = await generateSafeguardChecklistAction({ issueKey: 'PAY-142' }, deps);
    expect(checklist.ok).toBe(true);
    expect((checklist as any).checklist.length).toBeGreaterThan(0);

    // Without confirmCreate=true, write action refuses safely
    const blockedWrite = await createSafeguardSubtasksAction(
      {
        issueKey: 'PAY-142',
        safeguardTitles: 'Enforce idempotency key before retry',
        confirmCreate: false
      },
      deps
    );
    expect(blockedWrite.ok).toBe(false);
    expect((blockedWrite as any).errorCode).toBe('CONFIRMATION_REQUIRED');

    // With confirmCreate=true, creates subtask
    const allowedWrite = await createSafeguardSubtasksAction(
      {
        issueKey: 'PAY-142',
        safeguardTitles: 'Enforce idempotency key before retry',
        confirmCreate: true
      },
      deps
    );
    expect(allowedWrite.ok).toBe(true);
    expect((allowedWrite as any).createdSubtasks[0].key).toBe('PAY-999');
  });
});
