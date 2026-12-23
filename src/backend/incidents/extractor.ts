import {
  ExtractionMetadata,
  IncidentRecord,
  IncidentSeverity
} from '../../shared/types/index.js';
import { extractTechnicalKeywords, normalizeText } from '../utils/text.js';

export interface IncidentExtractionInput {
  title: string;
  structuredText: string;
  originalUrl: string;
  sourcePageId: string;
  sourceSpaceId?: string;
}

type SectionKey =
  | 'affectedService'
  | 'affectedComponent'
  | 'category'
  | 'severity'
  | 'failureTrigger'
  | 'rootCause'
  | 'impact'
  | 'detectionMethod'
  | 'resolution'
  | 'preventionMeasures'
  | 'technicalKeywords';

const HEADING_ALIASES: Array<{ key: SectionKey; patterns: RegExp[] }> = [
  {
    key: 'affectedService',
    patterns: [/^affected\s+service$/i, /^service$/i, /^system$/i]
  },
  {
    key: 'affectedComponent',
    patterns: [/^affected\s+components?$/i, /^components?$/i, /^module$/i, /^subsystem$/i]
  },
  {
    key: 'category',
    patterns: [/^incident\s+category$/i, /^category$/i, /^classification$/i]
  },
  {
    key: 'severity',
    patterns: [/^severity$/i, /^priority$/i, /^incident\s+severity$/i]
  },
  {
    key: 'failureTrigger',
    patterns: [
      /^failure\s+trigger$/i,
      /^trigger$/i,
      /^what\s+triggered/i,
      /^contributing\s+trigger/i
    ]
  },
  {
    key: 'rootCause',
    patterns: [/^root\s+cause$/i, /^underlying\s+cause$/i, /^cause$/i, /^why\s+it\s+happened$/i]
  },
  {
    key: 'impact',
    patterns: [/^impact$/i, /^customer\s+impact$/i, /^business\s+impact$/i]
  },
  {
    key: 'detectionMethod',
    patterns: [/^detection\s+method$/i, /^detection$/i, /^how\s+detected$/i, /^alerting$/i]
  },
  {
    key: 'resolution',
    patterns: [/^resolution$/i, /^remediation$/i, /^mitigation$/i, /^recovery$/i, /^fix$/i]
  },
  {
    key: 'preventionMeasures',
    patterns: [
      /^prevention\s+measures?$/i,
      /^preventive\s+actions?$/i,
      /^prevention$/i,
      /^action\s+items$/i,
      /^follow[- ]?up\s+actions?$/i,
      /^safeguards?$/i
    ]
  },
  {
    key: 'technicalKeywords',
    patterns: [/^technical\s+keywords$/i, /^keywords$/i, /^tags$/i]
  }
];

function matchHeadingToSection(headingText: string): SectionKey | null {
  const cleaned = headingText.replace(/^#+\s*/, '').replace(/:$/, '').trim();
  for (const entry of HEADING_ALIASES) {
    if (entry.patterns.some((rx) => rx.test(cleaned))) {
      return entry.key;
    }
  }
  return null;
}

function parseSeverity(raw: string): IncidentSeverity {
  const lower = raw.toLowerCase();
  if (/\b(sev[- ]?0|sev[- ]?1|p0|p1|critical)\b/.test(lower)) return 'critical';
  if (/\b(sev[- ]?2|p2|high)\b/.test(lower)) return 'high';
  if (/\b(sev[- ]?3|p3|medium|moderate)\b/.test(lower)) return 'medium';
  if (/\b(sev[- ]?4|p4|low|minor)\b/.test(lower)) return 'low';
  return 'unknown';
}

function parseBulletList(block: string): string[] {
  const lines = block
    .split('\n')
    .map((line) => line.replace(/^[-*•\d.)]+\s*/, '').trim())
    .filter((line) => line.length > 0);
  return Array.from(new Set(lines));
}

function parseInlineOrListKeywords(block: string): string[] {
  return block
    .split(/[\n,;]+/)
    .map((item) => item.replace(/^[-*•]\s*/, '').trim().toLowerCase())
    .filter((item) => item.length >= 2);
}

/**
 * Deterministically extracts structured incident fields from Confluence text.
 * Never fabricates missing root causes or prevention measures.
 */
export function extractStructuredIncident(input: IncidentExtractionInput): Omit<IncidentRecord, 'id' | 'importedAt' | 'updatedAt' | 'status' | 'isSynthetic'> {
  const lines = (input.structuredText || '').split('\n');
  const sections: Partial<Record<SectionKey, string[]>> = {};

  let activeSection: SectionKey | null = null;
  const unmappedLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // 1. Markdown/converted heading: "## Root Cause"
    if (/^#{1,6}\s+/.test(line)) {
      const matched = matchHeadingToSection(line);
      activeSection = matched;
      if (!matched) {
        unmappedLines.push(line.replace(/^#+\s*/, ''));
      }
      continue;
    }

    // 2. Inline label-value line: "Root Cause: missing idempotency key" or "| Root Cause | missing ... |"
    const tableMatch = line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|?$/);
    if (tableMatch) {
      const maybeSection = matchHeadingToSection(tableMatch[1]);
      if (maybeSection) {
        sections[maybeSection] = sections[maybeSection] ?? [];
        sections[maybeSection]!.push(tableMatch[2].trim());
        activeSection = maybeSection;
        continue;
      }
    }

    const colonIndex = line.indexOf(':');
    if (colonIndex > 2 && colonIndex < 40) {
      const labelPart = line.slice(0, colonIndex).replace(/^[-*•]\s*/, '').trim();
      const valuePart = line.slice(colonIndex + 1).trim();
      const matchedLabel = matchHeadingToSection(labelPart);
      if (matchedLabel) {
        activeSection = matchedLabel;
        if (valuePart) {
          sections[matchedLabel] = sections[matchedLabel] ?? [];
          sections[matchedLabel]!.push(valuePart);
        }
        continue;
      }
    }

    if (activeSection) {
      sections[activeSection] = sections[activeSection] ?? [];
      sections[activeSection]!.push(line);
    } else {
      unmappedLines.push(line);
    }
  }

  const joinSection = (key: SectionKey): string =>
    (sections[key] ?? []).join('\n').trim();

  const affectedService = joinSection('affectedService') || 'Unspecified';
  const affectedComponent = joinSection('affectedComponent') || 'Unspecified';
  const category = joinSection('category') || 'Uncategorized';
  const severityRaw = joinSection('severity');
  const severity = severityRaw ? parseSeverity(severityRaw) : 'unknown';
  const failureTrigger = joinSection('failureTrigger');
  const rootCause = joinSection('rootCause');
  const impact = joinSection('impact');
  const detectionMethod = joinSection('detectionMethod');
  const resolution = joinSection('resolution');
  const preventionRaw = joinSection('preventionMeasures');
  const preventionMeasures = preventionRaw ? parseBulletList(preventionRaw) : [];

  const explicitKeywordsRaw = joinSection('technicalKeywords');
  const explicitKeywords = explicitKeywordsRaw ? parseInlineOrListKeywords(explicitKeywordsRaw) : [];

  const extractedContentForKeywords = [
    input.title,
    affectedService !== 'Unspecified' ? affectedService : '',
    affectedComponent !== 'Unspecified' ? affectedComponent : '',
    failureTrigger,
    rootCause,
    resolution,
    preventionMeasures.join(' '),
    unmappedLines.join(' ')
  ]
    .filter(Boolean)
    .join(' ');

  const derivedKeywords = extractTechnicalKeywords(extractedContentForKeywords, 14);
  const technicalKeywords = Array.from(
    new Set([...explicitKeywords, ...derivedKeywords])
  ).slice(0, 20);

  const extractedFields: string[] = [];
  const missingFields: string[] = [];

  const trackField = (name: string, present: boolean) => {
    if (present) extractedFields.push(name);
    else missingFields.push(name);
  };

  trackField('title', Boolean(input.title.trim()));
  trackField('affectedService', affectedService !== 'Unspecified');
  trackField('affectedComponent', affectedComponent !== 'Unspecified');
  trackField('category', category !== 'Uncategorized');
  trackField('severity', severity !== 'unknown');
  trackField('failureTrigger', Boolean(failureTrigger));
  trackField('rootCause', Boolean(rootCause));
  trackField('impact', Boolean(impact));
  trackField('detectionMethod', Boolean(detectionMethod));
  trackField('resolution', Boolean(resolution));
  trackField('preventionMeasures', preventionMeasures.length > 0);
  trackField('technicalKeywords', technicalKeywords.length > 0);

  const parserNotes: string[] = [];
  if (!rootCause) {
    parserNotes.push(
      'No explicit Root Cause section was found in the source document. Left blank for human review.'
    );
  }
  if (preventionMeasures.length === 0) {
    parserNotes.push(
      'No explicit Prevention Measures section was found in the source document. Left empty for human review.'
    );
  }
  if (!failureTrigger) {
    parserNotes.push('Failure Trigger heading was not detected; review and populate if known.');
  }
  if (normalizeText(input.structuredText).length === 0) {
    parserNotes.push('Source Confluence page body appeared empty or contained no extractable text.');
  }

  const extractionMetadata: ExtractionMetadata = {
    source: 'confluence-page',
    extractedFields,
    missingFields,
    parserNotes,
    extractedAt: new Date().toISOString()
  };

  return {
    title: input.title.trim() || `Incident from Confluence ${input.sourcePageId}`,
    affectedService,
    affectedComponent,
    category,
    severity,
    failureTrigger,
    rootCause,
    impact,
    detectionMethod,
    resolution,
    preventionMeasures,
    technicalKeywords,
    originalUrl: input.originalUrl,
    sourcePageId: input.sourcePageId,
    sourceSpaceId: input.sourceSpaceId,
    extractionMetadata
  };
}
