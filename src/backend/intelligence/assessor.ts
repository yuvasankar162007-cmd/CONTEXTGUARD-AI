import { randomUUID } from 'node:crypto';
import {
  AppSettings,
  AssessmentOutcome,
  AssessmentRecord,
  IncidentMatch,
  IncidentRecord,
  JiraIssueContext,
  MatchStrength,
  SafeguardItem
} from '../../shared/types/index.js';
import {
  DEFAULT_APP_SETTINGS,
  SAFETY_DISCLAIMER_NO_GUARANTEE,
  SAFETY_DISCLAIMER_NON_PROBABILITY
} from '../../shared/constants/index.js';
import { matchIssueToIncidents } from './matcher.js';

function buildSafeguardChecklist(
  issue: JiraIssueContext,
  matches: IncidentMatch[],
  incidentsById: Map<string, IncidentRecord>
): SafeguardItem[] {
  const items: SafeguardItem[] = [];
  const seenTitles = new Set<string>();

  const pushUnique = (item: Omit<SafeguardItem, 'id'>) => {
    const key = item.title.trim().toLowerCase();
    if (!key || seenTitles.has(key)) return;
    seenTitles.add(key);
    items.push({
      ...item,
      id: `sg-${items.length + 1}`
    });
  };

  for (const match of matches) {
    for (const measure of match.historicalPreventionMeasures) {
      pushUnique({
        title: measure,
        description: `Derived from documented prevention measure in "${match.incidentTitle}" (${match.matchStrength}).`,
        sourceIncidentId: match.incidentId,
        sourceIncidentTitle: match.incidentTitle,
        origin: 'extracted-prevention',
        selected: true
      });
    }

    const fullIncident = incidentsById.get(match.incidentId);
    if (fullIncident && fullIncident.preventionMeasures.length === 0) {
      pushUnique({
        title: `Review incident "${match.incidentTitle}" (${fullIncident.sourcePageId}) for missing prevention steps`,
        description:
          'Historical incident had no extracted prevention measures; inspect the Confluence postmortem directly before implementation.',
        sourceIncidentId: match.incidentId,
        sourceIncidentTitle: match.incidentTitle,
        origin: 'recommended-verification',
        selected: true
      });
    }
  }

  if (matches.length > 0) {
    const topMatch = matches[0];
    pushUnique({
      title: `Add automated regression tests covering failure trigger from "${topMatch.incidentTitle}"`,
      description:
        'Verify test coverage targets the failure condition and edge cases noted in the matched historical incident.',
      sourceIncidentId: topMatch.incidentId,
      sourceIncidentTitle: topMatch.incidentTitle,
      origin: 'recommended-verification',
      selected: true
    });

    pushUnique({
      title: `Review historical Confluence incident documentation (${topMatch.sourcePageId})`,
      description: `Verify all team assumptions against ${topMatch.originalUrl}.`,
      sourceIncidentId: topMatch.incidentId,
      sourceIncidentTitle: topMatch.incidentTitle,
      origin: 'recommended-verification',
      selected: true
    });
  }

  if (issue.relatedUnresolvedIssues.length > 0 && matches.length > 0) {
    const keys = issue.relatedUnresolvedIssues.map((i) => i.key).join(', ');
    pushUnique({
      title: `Coordinate with unresolved related Jira issues (${keys})`,
      description:
        'Active unresolved issues exist in the same project/component; confirm no conflicting changes or compounding risk.',
      sourceIncidentId: matches[0].incidentId,
      sourceIncidentTitle: matches[0].incidentTitle,
      origin: 'recommended-verification',
      selected: false
    });
  }

  return items;
}

export function evaluateJiraIssueRisk(
  issue: JiraIssueContext,
  incidents: IncidentRecord[],
  settings: AppSettings = DEFAULT_APP_SETTINGS
): AssessmentRecord {
  const approvedIncidents = incidents.filter((inc) => inc.status === 'approved');
  const incidentsById = new Map(approvedIncidents.map((inc) => [inc.id, inc]));

  const matches = matchIssueToIncidents(issue, approvedIncidents, settings);
  const topMatchStrength: MatchStrength =
    matches.length > 0 ? matches[0].matchStrength : 'No Relevant Match Found';

  const missingInformationFlags: string[] = [];
  if (issue.description.trim().length < settings.requireDescriptionMinChars) {
    missingInformationFlags.push(
      `Jira issue description is short or missing (${issue.description.trim().length} chars; minimum recommended ${settings.requireDescriptionMinChars}).`
    );
  }
  if (issue.components.length === 0) {
    missingInformationFlags.push(
      'Jira issue has no Components assigned, limiting component-level matching.'
    );
  }
  if (approvedIncidents.length === 0) {
    missingInformationFlags.push(
      'The approved Incident Library is currently empty. Import and approve historical Confluence incidents to enable pattern matching.'
    );
  }

  for (const match of matches) {
    const full = incidentsById.get(match.incidentId);
    if (full && !full.rootCause) {
      missingInformationFlags.push(
        `Matched incident "${full.title}" has no documented root cause.`
      );
    }
    if (full && full.preventionMeasures.length === 0) {
      missingInformationFlags.push(
        `Matched incident "${full.title}" has no documented prevention measures.`
      );
    }
  }

  // Determine outcome strictly from traceable rules
  let outcome: AssessmentOutcome;
  if (
    matches.length > 0 &&
    (topMatchStrength === 'Strong Match' || topMatchStrength === 'Moderate Match')
  ) {
    outcome = 'REVIEW REQUIRED';
  } else if (missingInformationFlags.length > 0) {
    outcome = 'ADDITIONAL INFORMATION NEEDED';
  } else if (matches.length > 0) {
    // Weak Match with adequate context still warrants explicit review
    outcome = 'REVIEW REQUIRED';
  } else {
    outcome = 'NO RELEVANT PATTERN FOUND';
  }

  const supportingEvidence: string[] = [];
  for (const match of matches) {
    supportingEvidence.push(
      `[${match.matchStrength} | score ${match.deterministicScore}/100] "${match.incidentTitle}" (${match.affectedComponent}): ${match.reasonSummary}`
    );
  }
  if (issue.relatedUnresolvedIssues.length > 0) {
    supportingEvidence.push(
      `Related unresolved Jira issues in ${issue.projectKey}: ${issue.relatedUnresolvedIssues
        .map((r) => `${r.key} (${r.summary})`)
        .join('; ')}.`
    );
  }
  if (missingInformationFlags.length > 0) {
    supportingEvidence.push(...missingInformationFlags.map((flag) => `Information gap: ${flag}`));
  }

  const suggestedSafeguards = buildSafeguardChecklist(issue, matches, incidentsById);

  const developerReviewItems: string[] = [];
  if (matches.length > 0) {
    developerReviewItems.push(
      ...suggestedSafeguards.map((s) => s.title)
    );
  } else {
    developerReviewItems.push(
      'Verify issue description and affected components are populated.',
      'Confirm unit/integration tests and peer code review cover edge cases.',
      'Import any relevant team postmortems from Confluence if this area had prior outages.'
    );
  }

  const detected =
    matches.length > 0
      ? `Detected ${matches.length} relevant historical incident pattern(s) matching ${issue.issueKey} ("${issue.summary}"). Highest match strength: ${topMatchStrength}.`
      : approvedIncidents.length === 0
        ? `No approved historical incidents are currently indexed to compare against ${issue.issueKey}.`
        : `No matching historical incident pattern was found among ${approvedIncidents.length} approved incident record(s) for ${issue.issueKey}.`;

  const whyRelevant =
    matches.length > 0
      ? matches
          .map((m) => `"${m.incidentTitle}" matched because: ${m.reasonSummary}`)
          .join(' ')
      : missingInformationFlags.length > 0
        ? `Assessment requires additional context: ${missingInformationFlags.join(' ')}`
        : 'Current issue components, keywords, and description did not overlap above threshold with indexed approved incidents.';

  return {
    id: `asmt-${randomUUID()}`,
    issueKey: issue.issueKey,
    issueSummary: issue.summary,
    projectKey: issue.projectKey,
    outcome,
    topMatchStrength,
    issueSnapshot: issue,
    matches,
    explanation: {
      detected,
      relevantIncidents: matches.map((m) => `${m.incidentTitle} (${m.matchStrength})`),
      whyRelevant,
      supportingEvidence,
      developerReviewItems,
      safetyNotice: `${SAFETY_DISCLAIMER_NON_PROBABILITY} ${SAFETY_DISCLAIMER_NO_GUARANTEE}`
    },
    missingInformationFlags,
    suggestedSafeguards,
    assessedAt: new Date().toISOString(),
    weightsUsed: settings.weights
  };
}
