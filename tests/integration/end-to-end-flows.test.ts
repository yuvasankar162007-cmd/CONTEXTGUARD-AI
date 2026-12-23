import { describe, expect, it } from 'vitest';
import { ConfluenceClient, type ConfluenceApiAdapter } from '../../src/backend/confluence/client.js';
import { IncidentService } from '../../src/backend/incidents/service.js';
import { evaluateJiraIssueRisk } from '../../src/backend/intelligence/assessor.js';
import { JiraClient, type JiraApiAdapter } from '../../src/backend/jira/client.js';
import { SafeguardService } from '../../src/backend/safeguards/service.js';
import { createInMemoryKvsAdapter, StorageRepository } from '../../src/backend/storage/repository.js';

/**
 * Mocked integration tests verifying all 10 functional workflows across
 * Confluence import -> review/approval -> Jira analysis -> matching ->
 * evidence -> safeguards -> subtask creation -> audit -> error handling.
 * Note: Uses in-memory Forge KVS and mocked Atlassian HTTP adapters.
 */
describe('End-to-End ContextGuard Workflows (Mocked Atlassian Adapters)', () => {
  function setupEnvironment(opts: { confluenceStatus?: number; jiraStatus?: number } = {}) {
    const repo = new StorageRepository(createInMemoryKvsAdapter());
    const createdPayloads: any[] = [];

    const confluenceAdapter: ConfluenceApiAdapter = {
      async requestConfluenceAsUser(url: any) {
        const urlStr = typeof url === 'string' ? url : String(url?.value ?? url);
        if (opts.confluenceStatus && opts.confluenceStatus !== 200) {
          return {
            ok: false,
            status: opts.confluenceStatus,
            json: async () => ({}),
            text: async () => 'Forbidden'
          };
        }
        if (urlStr.includes('/wiki/api/v2/pages/554433')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: '554433',
              spaceId: 'ENG',
              title: 'INC-204: Duplicate Payment Charges on Timeout Retry',
              _links: {
                base: 'https://acme.atlassian.net/wiki',
                webui: '/spaces/ENG/pages/554433'
              },
              body: {
                storage: {
                  value: `
                    <p><strong>Affected Service:</strong> Billing Service</p>
                    <p><strong>Affected Component:</strong> Payment Gateway</p>
                    <p><strong>Category:</strong> Concurrency &amp; Idempotency</p>
                    <p><strong>Severity:</strong> Critical</p>
                    <h2>Failure Trigger</h2>
                    <p>Retry loop executed after 504 timeout without idempotency key.</p>
                    <h2>Root Cause</h2>
                    <p>Missing idempotency protection caused duplicate payment processing.</p>
                    <h2>Prevention Measures</h2>
                    <ul>
                      <li>Enforce idempotency key before retrying payments</li>
                      <li>Verify retry limits and exponential backoff</li>
                    </ul>
                  `
                }
              }
            }),
            text: async () => ''
          };
        }
        return { ok: false, status: 404, json: async () => ({}), text: async () => 'Not found' };
      }
    };

    const jiraAdapter: JiraApiAdapter = {
      async requestJiraAsUser(url: any, init?: any) {
        const urlStr = typeof url === 'string' ? url : String(url?.value ?? url);
        if (opts.jiraStatus && opts.jiraStatus !== 200) {
          return {
            ok: false,
            status: opts.jiraStatus,
            json: async () => ({}),
            text: async () => 'Denied'
          };
        }
        if (urlStr.includes('/rest/api/3/issue/PAY-142')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: '10142',
              key: 'PAY-142',
              self: 'https://acme.atlassian.net/rest/api/3/issue/10142',
              fields: {
                summary: 'Implement automatic payment retry functionality',
                description: {
                  type: 'doc',
                  version: 1,
                  content: [
                    {
                      type: 'paragraph',
                      content: [
                        {
                          type: 'text',
                          text: 'Retry Payment Gateway requests automatically on 504 timeouts in Billing Service.'
                        }
                      ]
                    }
                  ]
                },
                issuetype: { name: 'Story' },
                project: { key: 'PAY', name: 'Billing Service' },
                components: [{ name: 'Payment Gateway' }],
                labels: ['retry', 'payment'],
                priority: { name: 'High' },
                status: { name: 'In Progress' },
                updated: '2026-02-10T10:00:00.000Z'
              }
            }),
            text: async () => ''
          };
        }
        if (urlStr.includes('/rest/api/3/search/jql')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              issues: [
                {
                  key: 'PAY-140',
                  fields: {
                    summary: 'Investigate intermittent 504 responses',
                    status: { name: 'Open' },
                    issuetype: { name: 'Bug' }
                  }
                }
              ]
            }),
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
        if (urlStr.includes('/rest/api/3/issue/createmeta/PAY/issuetypes')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ issueTypes: [{ id: '10009', name: 'Subtask', subtask: true }] }),
            text: async () => ''
          };
        }
        if (urlStr.includes('/rest/api/3/issue') && init?.method === 'POST') {
          const parsed = JSON.parse(init.body);
          createdPayloads.push(parsed);
          return {
            ok: true,
            status: 201,
            json: async () => ({
              id: `900${createdPayloads.length}`,
              key: `PAY-${300 + createdPayloads.length}`,
              self: `https://acme.atlassian.net/rest/api/3/issue/900${createdPayloads.length}`
            }),
            text: async () => ''
          };
        }
        return { ok: false, status: 404, json: async () => ({}), text: async () => 'Not found' };
      }
    };

    const confluence = new ConfluenceClient(confluenceAdapter);
    const jira = new JiraClient(jiraAdapter);
    const incidents = new IncidentService(repo, confluence);
    const safeguards = new SafeguardService(repo, jira);

    return { repo, confluence, jira, incidents, safeguards, createdPayloads };
  }

  it('runs complete flow: import -> review/approve -> assess -> match -> safeguards -> subtasks -> audit', async () => {
    const { repo, jira, incidents, safeguards, createdPayloads } = setupEnvironment();

    // 1. Import from Confluence URL
    const imported = await incidents.importFromConfluence(
      'https://acme.atlassian.net/wiki/spaces/ENG/pages/554433/Postmortem'
    );
    expect(imported.incident.status).toBe('draft');
    expect(imported.incident.isSynthetic).toBe(false);
    expect(imported.incident.sourcePageId).toBe('554433');

    // 2. Review, edit, and approve
    const approved = await incidents.approveIncident(imported.incident.id);
    expect(approved.status).toBe('approved');

    // 3. Retrieve and analyze Jira issue
    const issue = await jira.getIssueContext('PAY-142');
    expect(issue.relatedUnresolvedIssues).toHaveLength(1);

    const approvedList = await repo.listIncidents('approved');
    const assessment = evaluateJiraIssueRisk(issue, approvedList);
    await repo.saveAssessment(assessment);

    // 4 & 5. Historical incident matched & evidence displayed
    expect(assessment.outcome).toBe('REVIEW REQUIRED');
    expect(assessment.matches).toHaveLength(1);
    expect(assessment.matches[0].matchStrength).toBe('Strong Match');
    expect(assessment.matches[0].originalUrl).toContain('554433');
    expect(assessment.explanation.supportingEvidence.length).toBeGreaterThan(0);

    // 6 & 7. Safeguards generated and subtasks created after confirmation
    const selectedSafeguards = assessment.suggestedSafeguards.slice(0, 2).map((s) => ({
      title: s.title,
      description: s.description,
      sourceIncidentTitle: s.sourceIncidentTitle
    }));

    const audit = await safeguards.applySafeguardChecklist({
      issueKey: 'PAY-142',
      assessmentId: assessment.id,
      safeguards: selectedSafeguards,
      confirmCreate: true
    });

    expect(audit.createdSubtasks).toHaveLength(2);
    expect(createdPayloads[0].fields.parent.key).toBe('PAY-142');
    expect(createdPayloads[0].fields.issuetype.id).toBe('10009');

    // 8. Assessment & audit persisted
    const storedAssessments = await repo.listAssessments('PAY-142');
    const storedAudits = await repo.listAuditRecords('PAY-142');
    expect(storedAssessments).toHaveLength(1);
    expect(storedAudits).toHaveLength(1);
  });

  it('handles Confluence permission error (403) and empty incident library cleanly', async () => {
    const { incidents, jira, repo } = setupEnvironment({ confluenceStatus: 403 });

    await expect(incidents.importFromConfluence('554433')).rejects.toMatchObject({
      code: 'CONFLUENCE_PERMISSION_DENIED'
    });

    const issue = await jira.getIssueContext('PAY-142');
    const assessment = evaluateJiraIssueRisk(issue, await repo.listIncidents('approved'));
    expect(assessment.outcome).toBe('ADDITIONAL INFORMATION NEEDED');
    expect(assessment.missingInformationFlags.some((f) => f.includes('empty'))).toBe(true);
  });
});
