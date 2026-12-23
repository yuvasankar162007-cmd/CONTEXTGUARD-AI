import { describe, expect, it } from 'vitest';
import { JiraClient, type JiraApiAdapter } from '../../src/backend/jira/client.js';
import { SafeguardService } from '../../src/backend/safeguards/service.js';
import { createInMemoryKvsAdapter, StorageRepository } from '../../src/backend/storage/repository.js';
import { AppError } from '../../src/backend/utils/validation.js';

function createMockJiraAdapter(options: {
  hasCreatePermission?: boolean;
  failSecondCreate?: boolean;
} = {}): JiraApiAdapter {
  let createCalls = 0;
  return {
    async requestJiraAsUser(url: any, init?: any) {
      const urlStr = typeof url === 'string' ? url : String(url?.value ?? url);
      if (urlStr.includes('/rest/api/3/mypermissions')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            permissions: {
              CREATE_ISSUES: {
                havePermission: options.hasCreatePermission ?? true
              }
            }
          }),
          text: async () => ''
        };
      }
      if (urlStr.includes('/rest/api/3/issue/createmeta/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            issueTypes: [{ id: '10005', name: 'Sub-task', subtask: true }]
          }),
          text: async () => ''
        };
      }
      if (urlStr.includes('/rest/api/3/issue/') && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: '10142',
            key: 'PAY-142',
            self: 'https://example.atlassian.net/rest/api/3/issue/10142',
            fields: {
              summary: 'Implement payment retry',
              description: null,
              issuetype: { name: 'Story' },
              project: { key: 'PAY', name: 'Billing' },
              components: [{ name: 'Payment Gateway' }],
              labels: ['retry'],
              priority: { name: 'High' },
              status: { name: 'In Progress' },
              updated: '2026-02-01T00:00:00.000Z'
            }
          }),
          text: async () => ''
        };
      }
      if (urlStr.includes('/rest/api/3/search/jql')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ issues: [] }),
          text: async () => ''
        };
      }
      if (urlStr.includes('/rest/api/3/issue') && init?.method === 'POST') {
        createCalls += 1;
        if (options.failSecondCreate && createCalls === 2) {
          return {
            ok: false,
            status: 400,
            json: async () => ({}),
            text: async () => 'Field summary invalid'
          };
        }
        return {
          ok: true,
          status: 201,
          json: async () => ({
            id: `1020${createCalls}`,
            key: `PAY-${200 + createCalls}`,
            self: `https://example.atlassian.net/rest/api/3/issue/1020${createCalls}`
          }),
          text: async () => ''
        };
      }
      return {
        ok: false,
        status: 404,
        json: async () => ({}),
        text: async () => 'Not found'
      };
    }
  };
}

describe('Safeguard Prevention Engine', () => {
  it('refuses subtask creation without explicit confirmCreate=true', async () => {
    const repo = new StorageRepository(createInMemoryKvsAdapter());
    const jira = new JiraClient(createMockJiraAdapter());
    const service = new SafeguardService(repo, jira);

    await expect(
      service.applySafeguardChecklist({
        issueKey: 'PAY-142',
        safeguards: [{ title: 'Review idempotency handling' }],
        confirmCreate: false
      })
    ).rejects.toThrow(AppError);
  });

  it('blocks subtask creation when user lacks CREATE_ISSUES permission', async () => {
    const repo = new StorageRepository(createInMemoryKvsAdapter());
    const jira = new JiraClient(createMockJiraAdapter({ hasCreatePermission: false }));
    const service = new SafeguardService(repo, jira);

    await expect(
      service.applySafeguardChecklist({
        issueKey: 'PAY-142',
        safeguards: [{ title: 'Review idempotency handling' }],
        confirmCreate: true
      })
    ).rejects.toMatchObject({ code: 'JIRA_PERMISSION_DENIED' });
  });

  it('creates subtasks and logs audit trail, including partial failures truthfully', async () => {
    const repo = new StorageRepository(createInMemoryKvsAdapter());
    const jira = new JiraClient(createMockJiraAdapter({ failSecondCreate: true }));
    const service = new SafeguardService(repo, jira);

    const audit = await service.applySafeguardChecklist({
      issueKey: 'PAY-142',
      safeguards: [
        { title: 'Review idempotency handling' },
        { title: 'Add 504 retry integration tests' }
      ],
      confirmCreate: true
    });

    expect(audit.decision).toBe('partial-failure');
    expect(audit.createdSubtasks).toHaveLength(1);
    expect(audit.createdSubtasks[0].key).toBe('PAY-201');
    expect(audit.failedSubtasks).toHaveLength(1);

    const storedAudits = await repo.listAuditRecords('PAY-142');
    expect(storedAudits).toHaveLength(1);
  });
});
