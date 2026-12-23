import api, { route } from '@forge/api';
import { withRetry } from '../utils/retry.js';
import { confluenceStorageToStructuredText } from '../utils/text.js';
import { AppError, parseConfluencePageId } from '../utils/validation.js';
import { ForgeHttpResponse, ForgeRequestOptions } from '../jira/client.js';

export interface ConfluenceApiAdapter {
  requestConfluenceAsUser: (url: any, init?: ForgeRequestOptions) => Promise<ForgeHttpResponse>;
}

const defaultConfluenceAdapter: ConfluenceApiAdapter = {
  requestConfluenceAsUser: (url, init) => api.asUser().requestConfluence(url, init)
};

export interface ConfluencePagePayload {
  pageId: string;
  spaceId?: string;
  title: string;
  url: string;
  storageHtml: string;
  structuredText: string;
  versionNumber?: number;
}

function mapConfluenceError(status: number, pageId: string, bodyText: string): AppError {
  if (status === 401 || status === 403) {
    return new AppError(
      'CONFLUENCE_PERMISSION_DENIED',
      `Access denied for Confluence page ${pageId}. Ensure Confluence is linked on this site and your user has permission to view this page.`,
      status,
      bodyText
    );
  }
  if (status === 404) {
    return new AppError(
      'CONFLUENCE_PAGE_NOT_FOUND',
      `Confluence page ${pageId} was not found or is inaccessible.`,
      404,
      bodyText
    );
  }
  if (status === 429) {
    return new AppError(
      'CONFLUENCE_RATE_LIMITED',
      'Confluence API rate limit reached. Please retry in a moment.',
      429,
      bodyText
    );
  }
  return new AppError(
    'CONFLUENCE_API_ERROR',
    `Confluence API error (${status}) while reading page ${pageId}.`,
    status,
    bodyText
  );
}

export class ConfluenceClient {
  private readonly adapter: ConfluenceApiAdapter;

  constructor(adapter: ConfluenceApiAdapter = defaultConfluenceAdapter) {
    this.adapter = adapter;
  }

  async checkConnection(): Promise<{ connected: boolean; message: string }> {
    try {
      const res = await withRetry(() =>
        this.adapter.requestConfluenceAsUser(route`/wiki/api/v2/pages?limit=1`, {
          headers: { Accept: 'application/json' }
        })
      );
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          return {
            connected: false,
            message:
              'Confluence access is not authorized or Confluence is not linked for this site yet.'
          };
        }
        return {
          connected: false,
          message: `Confluence API returned HTTP ${res.status}.`
        };
      }
      return {
        connected: true,
        message: 'Confluence Cloud REST API v2 is reachable and authorized for the current user.'
      };
    } catch (err) {
      return {
        connected: false,
        message:
          err instanceof Error
            ? err.message
            : 'Unable to reach Confluence API. Verify Confluence app compatibility link.'
      };
    }
  }

  async getPageByReference(reference: string): Promise<ConfluencePagePayload> {
    const { pageId, normalizedUrl } = parseConfluencePageId(reference);

    const res = await withRetry(() =>
      this.adapter.requestConfluenceAsUser(
        route`/wiki/api/v2/pages/${pageId}?body-format=storage`,
        { headers: { Accept: 'application/json' } }
      )
    );

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw mapConfluenceError(res.status, pageId, body);
    }

    const page = await res.json();
    const storageHtml = String(page?.body?.storage?.value ?? '');
    const structuredText = confluenceStorageToStructuredText(storageHtml);

    const webuiPath = page?._links?.webui ? String(page._links.webui) : '';
    const baseLink = page?._links?.base ? String(page._links.base) : '';
    const resolvedUrl =
      baseLink && webuiPath
        ? `${baseLink.replace(/\/$/, '')}${webuiPath}`
        : normalizedUrl || `https://atlassian.net/wiki/pages/viewpage.action?pageId=${pageId}`;

    return {
      pageId: String(page?.id ?? pageId),
      spaceId: page?.spaceId ? String(page.spaceId) : undefined,
      title: String(page?.title ?? `Confluence Page ${pageId}`),
      url: resolvedUrl,
      storageHtml,
      structuredText,
      versionNumber: typeof page?.version?.number === 'number' ? page.version.number : undefined
    };
  }
}
