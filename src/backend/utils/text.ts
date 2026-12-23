const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'when', 'where',
  'what', 'which', 'were', 'was', 'are', 'is', 'be', 'been', 'being', 'have',
  'has', 'had', 'will', 'would', 'should', 'could', 'can', 'may', 'might',
  'must', 'not', 'but', 'all', 'any', 'each', 'some', 'more', 'most', 'other',
  'such', 'only', 'than', 'then', 'there', 'their', 'they', 'them', 'these',
  'those', 'about', 'above', 'after', 'before', 'between', 'during', 'under',
  'over', 'again', 'further', 'once', 'here', 'issue', 'task', 'story',
  'incident', 'page', 'update', 'add', 'new', 'fix', 'use', 'using', 'used',
  'make', 'need', 'needs', 'ensure', 'check', 'review', 'also', 'via', 'per'
]);

const TECHNICAL_SYNONYMS: Record<string, string[]> = {
  idempotency: ['idempotent', 'deduplication', 'dedupe', 'duplicate'],
  retry: ['retries', 'retrying', 'backoff', 'exponential'],
  payment: ['payments', 'billing', 'checkout', 'charge', 'invoice', 'stripe'],
  timeout: ['timeouts', 'timed', 'deadline', 'latency'],
  cache: ['caching', 'redis', 'memcached', 'stale', 'ttl', 'invalidation'],
  migration: ['migrations', 'schema', 'alter', 'ddl', 'lock'],
  webhook: ['webhooks', 'callback', 'event', 'signature'],
  auth: ['authentication', 'authorization', 'oauth', 'token', 'jwt', 'session', 'permission'],
  concurrency: ['concurrent', 'race', 'lock', 'mutex', 'deadlock', 'parallel'],
  database: ['db', 'sql', 'postgres', 'mysql', 'query', 'connection', 'pool'],
  ratelimit: ['rate-limit', 'throttle', 'throttling', '429', 'quota']
};

const SYNONYM_LOOKUP = new Map<string, string>();
for (const [canonical, variants] of Object.entries(TECHNICAL_SYNONYMS)) {
  SYNONYM_LOOKUP.set(canonical, canonical);
  for (const variant of variants) {
    SYNONYM_LOOKUP.set(variant, canonical);
  }
}

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[^a-z0-9._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function canonicalizeToken(token: string): string {
  const cleaned = token.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  if (!cleaned) return '';
  return SYNONYM_LOOKUP.get(cleaned) ?? cleaned;
}

export function tokenize(input: string): string[] {
  if (!input) return [];
  const rawTokens = normalizeText(input).split(' ');
  const results = new Set<string>();

  for (const raw of rawTokens) {
    const cleaned = raw.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
    if (cleaned.length < 3 || STOP_WORDS.has(cleaned)) continue;
    results.add(cleaned);
    const canonical = canonicalizeToken(cleaned);
    if (canonical && canonical.length >= 3 && !STOP_WORDS.has(canonical)) {
      results.add(canonical);
    }
  }

  return Array.from(results);
}

export function extractTechnicalKeywords(input: string, maxKeywords = 20): string[] {
  const counts = new Map<string, number>();
  const rawTokens = normalizeText(input).split(' ');
  for (const raw of rawTokens) {
    const cleaned = raw.replace(/^[^a-z0-9-]+|[^a-z0-9-]+$/g, '');
    if (cleaned.length < 3 || STOP_WORDS.has(cleaned)) continue;
    const key = canonicalizeToken(cleaned) || cleaned;
    if (STOP_WORDS.has(key)) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxKeywords)
    .map(([kw]) => kw);
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'");
}

/**
 * Converts Confluence XHTML storage format into structured plain text preserving headings and list boundaries.
 */
export function confluenceStorageToStructuredText(html: string): string {
  if (!html) return '';
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, '\n\n## $2\n')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
    .replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, '\n$1')
    .replace(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi, ' | $1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|blockquote|ul|ol|table)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  text = decodeHtmlEntities(text);

  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();
}

/**
 * Recursively extracts readable plain text from Atlassian Document Format (ADF) JSON.
 */
export function adfToPlainText(node: unknown): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) {
    return node.map(adfToPlainText).filter(Boolean).join('\n');
  }
  if (typeof node !== 'object') return '';

  const obj = node as {
    type?: string;
    text?: string;
    content?: unknown[];
    attrs?: { text?: string; url?: string };
  };

  if (obj.type === 'text' && typeof obj.text === 'string') {
    return obj.text;
  }
  if (obj.type === 'hardBreak') {
    return '\n';
  }
  if (obj.type === 'mention' && obj.attrs?.text) {
    return obj.attrs.text;
  }
  if (obj.type === 'inlineCard' && obj.attrs?.url) {
    return obj.attrs.url;
  }

  const children = Array.isArray(obj.content) ? obj.content.map(adfToPlainText).filter(Boolean) : [];
  const blockTypes = new Set([
    'doc', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem',
    'blockquote', 'codeBlock', 'panel', 'tableRow'
  ]);
  const separator = obj.type && blockTypes.has(obj.type) ? '\n' : ' ';
  const joined = children.join(separator).trim();
  if (obj.type === 'listItem' && joined) {
    return `- ${joined}`;
  }
  return joined;
}

/**
 * Converts plain text into a minimal valid Jira Atlassian Document Format (ADF) document.
 */
export function plainTextToAdf(text: string): {
  type: 'doc';
  version: 1;
  content: Array<{ type: 'paragraph'; content: Array<{ type: 'text'; text: string }> }>;
} {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const paragraphs = (lines.length > 0 ? lines : ['No additional description provided.']).map((line) => ({
    type: 'paragraph' as const,
    content: [{ type: 'text' as const, text: line }]
  }));

  return {
    type: 'doc',
    version: 1,
    content: paragraphs
  };
}
