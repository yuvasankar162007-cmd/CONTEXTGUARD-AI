import api, { route } from '@forge/api';
import {
  CreatedSubtaskResult,
  JiraIssueContext,
  RelatedJiraIssueSummary
} from '../../shared/types/index.js';
import { adfToPlainText, plainTextToAdf } from '../utils/text.js';
import { withRetry } from '../utils/retry.js';
import { AppError, validateJiraIssueKey } from '../utils/validation.js';

export interface ForgeHttpResponse {
  ok: boolean;
  status: number;
  headers?: { get?: (name: string) => string | null };
  json: () => Promise<any>;
  text: () => Promise<string>;
}

export interface ForgeRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface JiraApiAdapter {
  requestJiraAsUser: (url: any, init?: ForgeRequestOptions) => Promise<ForgeHttpResponse>;
}

const defaultJiraAdapter: JiraApiAdapter = {
  requestJiraAsUser: (url, init) => api.asUser().requestJira(url, init)
};

function mapJiraError(status: number, context: string, bodyText: string): AppError {
  if (status === 401 || status === 403) {
    return new AppError(
      'JIRA_PERMISSION_DENIED',
      `You do not have Jira permission to ${context}.`,
      status,
      bodyText
    );
  }
  if (status === 404) {
    return new AppError(
      'JIRA_NOT_FOUND',
      `The requested Jira resource was not found while trying to ${context}.`,
      404,
      bodyText
    );
  }
  if (status === 429) {
    return new AppError(
      'JIRA_RATE_LIMITED',
      'Jira API rate limit reached. Please retry in a moment.',
      429,
      bodyText
    );
  }
  return new AppError(
    'JIRA_API_ERROR',
    `Jira API error (${status}) while trying to ${context}.`,
    status,
    bodyText
  );
}

export class JiraClient {
  private readonly adapter: JiraApiAdapter;

  constructor(adapter: JiraApiAdapter = defaultJiraAdapter) {
    this.adapter = adapter;
  }

  async checkConnection(): Promise<{ connected: boolean; message: string }> {
    try {
      const res = await withRetry(() =>
        this.adapter.requestJiraAsUser(route`/rest/api/3/myself`, {
          headers: { Accept: 'application/json' }
        })
      );
      if (!res.ok) {
        return {
          connected: false,
          message: `Jira API returned HTTP ${res.status}. Verify Jira permissions for the current user.`
        };
      }
      const data = await res.json();
      return {
        connected: true,
        message: `Connected as ${data?.displayName || 'authenticated Jira user'}.`
      };
    } catch (err) {
      return {
        connected: false,
        message: err instanceof Error ? err.message : 'Unable to reach Jira API.'
      };
    }
  }

  async getIssueContext(rawIssueKey: string): Promise<JiraIssueContext> {
    const issueKey = validateJiraIssueKey(rawIssueKey);
    const fieldsParam = 'summary,description,issuetype,project,components,labels,priority,status,updated';

    const res = await withRetry(() =>
      this.adapter.requestJiraAsUser(
        route`/rest/api/3/issue/${issueKey}?fields=${fieldsParam}`,
        { headers: { Accept: 'application/json' } }
      )
    );

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw mapJiraError(res.status, `read issue ${issueKey}`, body);
    }

    const issue = await res.json();
    const fields = issue?.fields ?? {};
    const projectKey = String(fields.project?.key ?? issueKey.split('-')[0]);
    const components: string[] = Array.isArray(fields.components)
      ? fields.components.map((c: { name?: string }) => c?.name).filter((n: unknown): n is string => typeof n === 'string' && n.length > 0)
      : [];
    const labels: string[] = Array.isArray(fields.labels)
      ? fields.labels.filter((l: unknown): l is string => typeof l === 'string' && l.length > 0)
      : [];

    const descriptionText =
      typeof fields.description === 'string'
        ? fields.description
        : adfToPlainText(fields.description);

    const selfUrl: string = typeof issue?.self === 'string' ? issue.self : '';
    const baseOriginMatch = selfUrl.match(/^(https:\/\/[^/]+)/);
    const browseUrl = baseOriginMatch ? `${baseOriginMatch[1]}/browse/${issue.key || issueKey}` : `/browse/${issue.key || issueKey}`;

    const relatedUnresolvedIssues = await this.findRelatedUnresolvedIssues(
      issue.key || issueKey,
      projectKey,
      components
    );

    return {
      issueKey: issue.key || issueKey,
      issueId: String(issue.id ?? ''),
      summary: String(fields.summary ?? ''),
      description: descriptionText,
      issueType: String(fields.issuetype?.name ?? 'Unknown'),
      projectKey,
      projectName: String(fields.project?.name ?? projectKey),
      components,
      labels,
      priority: String(fields.priority?.name ?? 'Unspecified'),
      status: String(fields.status?.name ?? 'Unknown'),
      url: browseUrl,
      updatedAt: String(fields.updated ?? new Date().toISOString()),
      relatedUnresolvedIssues
    };
  }

  async findRelatedUnresolvedIssues(
    excludeIssueKey: string,
    projectKey: string,
    components: string[]
  ): Promise<RelatedJiraIssueSummary[]> {
    try {
      const safeProject = projectKey.replace(/[^A-Z0-9_]/gi, '');
      let jql = `project = "${safeProject}" AND resolution = Unresolved AND key != "${excludeIssueKey}"`;
      if (components.length > 0) {
        const quotedComponents = components
          .slice(0, 3)
          .map((c) => `"${c.replace(/"/g, '\\"')}"`)
          .join(', ');
        jql += ` AND component in (${quotedComponents})`;
      }
      jql += ' ORDER BY updated DESC';

      const res = await withRetry(() =>
        this.adapter.requestJiraAsUser(
          route`/rest/api/3/search/jql?jql=${jql}&maxResults=5&fields=summary,status,issuetype`,
          { headers: { Accept: 'application/json' } }
        )
      );

      if (!res.ok) {
        return [];
      }
      const data = await res.json();
      const issues = Array.isArray(data?.issues) ? data.issues : [];
      return issues.map((item: any) => ({
        key: String(item.key ?? ''),
        summary: String(item.fields?.summary ?? ''),
        status: String(item.fields?.status?.name ?? 'Open'),
        issueType: String(item.fields?.issuetype?.name ?? 'Task')
      }));
    } catch {
      return [];
    }
  }

  async verifyCreateIssuePermission(issueKey: string): Promise<boolean> {
    const validatedKey = validateJiraIssueKey(issueKey);
    const res = await withRetry(() =>
      this.adapter.requestJiraAsUser(
        route`/rest/api/3/mypermissions?issueKey=${validatedKey}&permissions=CREATE_ISSUES`,
        { headers: { Accept: 'application/json' } }
      )
    );
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw mapJiraError(res.status, `verify permissions on ${validatedKey}`, body);
    }
    const data = await res.json();
    return Boolean(data?.permissions?.CREATE_ISSUES?.havePermission);
  }

  async resolveSubtaskIssueTypeId(projectKey: string): Promise<{ id?: string; name: string }> {
    const res = await withRetry(() =>
      this.adapter.requestJiraAsUser(
        route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`,
        { headers: { Accept: 'application/json' } }
      )
    );
    if (res.ok) {
      const data = await res.json();
      const issueTypes: any[] = Array.isArray(data?.issueTypes) ? data.issueTypes : [];
      const subtaskType = issueTypes.find((t) => Boolean(t?.subtask));
      if (subtaskType) {
        return {
          id: subtaskType.id ? String(subtaskType.id) : undefined,
          name: String(subtaskType.name ?? 'Subtask')
        };
      }
    }
    return { name: 'Sub-task' };
  }

  async createSubtask(params: {
    parentIssueKey: string;
    projectKey: string;
    summary: string;
    description: string;
    subtaskIssueType: { id?: string; name: string };
  }): Promise<CreatedSubtaskResult> {
    const parentKey = validateJiraIssueKey(params.parentIssueKey);
    const issuetypePayload = params.subtaskIssueType.id
      ? { id: params.subtaskIssueType.id }
      : { name: params.subtaskIssueType.name };

    const bodyPayload = {
      fields: {
        project: { key: params.projectKey },
        parent: { key: parentKey },
        issuetype: issuetypePayload,
        summary: params.summary.slice(0, 250),
        description: plainTextToAdf(params.description)
      }
    };

    const res = await withRetry(() =>
      this.adapter.requestJiraAsUser(route`/rest/api/3/issue`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(bodyPayload)
      })
    );

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw mapJiraError(res.status, `create safeguard subtask under ${parentKey}`, body);
    }

    const created = await res.json();
    const selfUrl = typeof created?.self === 'string' ? created.self : '';
    const originMatch = selfUrl.match(/^(https:\/\/[^/]+)/);
    return {
      key: String(created.key ?? ''),
      id: String(created.id ?? ''),
      summary: params.summary,
      url: originMatch && created.key ? `${originMatch[1]}/browse/${created.key}` : undefined
    };
  }
}
