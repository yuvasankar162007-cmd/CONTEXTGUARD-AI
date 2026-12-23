import {
  AppSettings,
  IncidentMatch,
  IncidentRecord,
  JiraIssueContext,
  MatchSignal,
  MatchStrength
} from '../../shared/types/index.js';
import { DEFAULT_APP_SETTINGS } from '../../shared/constants/index.js';
import { canonicalizeToken, normalizeText, tokenize } from '../utils/text.js';

function computeOverlapRatio(
  targetTokens: string[],
  issueTokenSet: Set<string>,
  denominatorCap = 5
): { ratio: number; matched: string[] } {
  if (targetTokens.length === 0 || issueTokenSet.size === 0) {
    return { ratio: 0, matched: [] };
  }
  const uniqueTarget = Array.from(new Set(targetTokens));
  const matched: string[] = [];
  for (const token of uniqueTarget) {
    if (issueTokenSet.has(token)) {
      matched.push(token);
    }
  }
  if (matched.length === 0) {
    return { ratio: 0, matched: [] };
  }
  const denominator = Math.min(Math.max(uniqueTarget.length, 1), denominatorCap);
  const ratio = Math.min(1, matched.length / denominator);
  return { ratio, matched: matched.slice(0, 8) };
}

function computeComponentSimilarity(
  issue: JiraIssueContext,
  incident: IncidentRecord
): { ratio: number; matched: string[]; explanation: string } {
  const incidentComp = normalizeText(incident.affectedComponent);
  if (!incidentComp || incidentComp === 'unspecified') {
    return {
      ratio: 0,
      matched: [],
      explanation: 'Incident has no specific affected component recorded.'
    };
  }

  const issueComponentsNorm = issue.components.map((c) => normalizeText(c)).filter(Boolean);
  const issueLabelsNorm = issue.labels.map((l) => normalizeText(l)).filter(Boolean);
  const issueTextTokens = new Set(tokenize(`${issue.summary} ${issue.description}`));

  // Direct component or label match
  for (const comp of issueComponentsNorm) {
    if (comp === incidentComp || comp.includes(incidentComp) || incidentComp.includes(comp)) {
      return {
        ratio: 1,
        matched: [incident.affectedComponent],
        explanation: `Jira component "${comp}" directly matches incident component "${incident.affectedComponent}".`
      };
    }
  }

  for (const label of issueLabelsNorm) {
    if (label === incidentComp || label.includes(incidentComp) || incidentComp.includes(label)) {
      return {
        ratio: 0.85,
        matched: [incident.affectedComponent],
        explanation: `Jira label "${label}" matches incident component "${incident.affectedComponent}".`
      };
    }
  }

  // Token overlap between incident component and Jira component/text tokens
  const compTokens = tokenize(incident.affectedComponent);
  const issueCompTokenSet = new Set(
    tokenize([...issue.components, ...issue.labels].join(' '))
  );

  const compOverlap = computeOverlapRatio(compTokens, issueCompTokenSet, 2);
  if (compOverlap.ratio > 0) {
    return {
      ratio: compOverlap.ratio * 0.85,
      matched: compOverlap.matched,
      explanation: `Jira component/label metadata shares terms (${compOverlap.matched.join(', ')}) with affected component "${incident.affectedComponent}".`
    };
  }

  const textOverlap = computeOverlapRatio(compTokens, issueTextTokens, 2);
  if (textOverlap.ratio > 0) {
    return {
      ratio: textOverlap.ratio * 0.65,
      matched: textOverlap.matched,
      explanation: `Jira issue text references component terms (${textOverlap.matched.join(', ')}) matching "${incident.affectedComponent}".`
    };
  }

  return {
    ratio: 0,
    matched: [],
    explanation: 'No component overlap detected.'
  };
}

function classifyMatchStrength(score: number, settings: AppSettings): MatchStrength {
  if (score >= settings.thresholds.strongMatchMin) return 'Strong Match';
  if (score >= settings.thresholds.moderateMatchMin) return 'Moderate Match';
  if (score >= settings.thresholds.weakMatchMin) return 'Weak Match';
  return 'No Relevant Match Found';
}

export function matchIssueToIncidents(
  issue: JiraIssueContext,
  incidents: IncidentRecord[],
  settings: AppSettings = DEFAULT_APP_SETTINGS
): IncidentMatch[] {
  const approvedIncidents = incidents.filter((inc) => inc.status === 'approved');
  if (approvedIncidents.length === 0) {
    return [];
  }

  const issueWorkItemText = [
    issue.summary,
    issue.description,
    issue.components.join(' '),
    issue.labels.join(' ')
  ].join(' ');
  const issueWorkItemTokenSet = new Set(tokenize(issueWorkItemText));
  const issueServiceTokenSet = new Set(
    tokenize(`${issueWorkItemText} ${issue.projectName}`)
  );
  const issueBodyTokenSet = new Set(tokenize(`${issue.summary} ${issue.description}`));

  const weights = settings.weights;
  const totalWeight =
    weights.component +
    weights.service +
    weights.keywords +
    weights.failureTrigger +
    weights.description +
    weights.prevention;

  if (totalWeight <= 0) {
    return [];
  }

  const matches: IncidentMatch[] = [];

  for (const incident of approvedIncidents) {
    const signals: MatchSignal[] = [];

    // 1. Component similarity
    const compSim = computeComponentSimilarity(issue, incident);
    signals.push({
      dimension: 'component',
      label: 'Component Similarity',
      weight: weights.component,
      contribution: Number(((compSim.ratio * weights.component) / totalWeight * 100).toFixed(1)),
      matchedTerms: compSim.matched,
      explanation: compSim.explanation
    });

    // 2. Service similarity
    const serviceTokens =
      incident.affectedService && incident.affectedService !== 'Unspecified'
        ? tokenize(incident.affectedService)
        : [];
    const serviceOverlap = computeOverlapRatio(serviceTokens, issueServiceTokenSet, 2);
    signals.push({
      dimension: 'service',
      label: 'Service Similarity',
      weight: weights.service,
      contribution: Number(((serviceOverlap.ratio * weights.service) / totalWeight * 100).toFixed(1)),
      matchedTerms: serviceOverlap.matched,
      explanation:
        serviceOverlap.matched.length > 0
          ? `Issue references service terms (${serviceOverlap.matched.join(', ')}) aligned with "${incident.affectedService}".`
          : 'No service-name overlap detected.'
    });

    // 3. Technical keyword matching
    const kwTokens = incident.technicalKeywords.flatMap((kw) => {
      const norm = canonicalizeToken(kw);
      return norm ? [kw.toLowerCase(), norm] : [kw.toLowerCase()];
    });
    const kwOverlap = computeOverlapRatio(kwTokens, issueWorkItemTokenSet, 4);
    signals.push({
      dimension: 'keywords',
      label: 'Technical Keywords',
      weight: weights.keywords,
      contribution: Number(((kwOverlap.ratio * weights.keywords) / totalWeight * 100).toFixed(1)),
      matchedTerms: kwOverlap.matched,
      explanation:
        kwOverlap.matched.length > 0
          ? `Matched technical keywords: ${kwOverlap.matched.join(', ')}.`
          : 'No technical keyword overlap detected.'
    });

    // 4. Failure trigger similarity
    const triggerTokens = tokenize(incident.failureTrigger);
    const triggerOverlap = computeOverlapRatio(triggerTokens, issueBodyTokenSet, 4);
    signals.push({
      dimension: 'failureTrigger',
      label: 'Failure Trigger Similarity',
      weight: weights.failureTrigger,
      contribution: Number(((triggerOverlap.ratio * weights.failureTrigger) / totalWeight * 100).toFixed(1)),
      matchedTerms: triggerOverlap.matched,
      explanation:
        triggerOverlap.matched.length > 0
          ? `Issue text overlaps with recorded failure trigger on terms: ${triggerOverlap.matched.join(', ')}.`
          : 'No failure-trigger overlap detected.'
    });

    // 5. Issue description vs root cause & resolution
    const incidentContextTokens = tokenize(`${incident.title} ${incident.rootCause} ${incident.resolution}`);
    const descOverlap = computeOverlapRatio(incidentContextTokens, issueBodyTokenSet, 6);
    signals.push({
      dimension: 'description',
      label: 'Issue Description & Root Cause',
      weight: weights.description,
      contribution: Number(((descOverlap.ratio * weights.description) / totalWeight * 100).toFixed(1)),
      matchedTerms: descOverlap.matched,
      explanation:
        descOverlap.matched.length > 0
          ? `Issue summary/description shares failure context terms (${descOverlap.matched.join(', ')}).`
          : 'No root-cause/resolution description overlap detected.'
    });

    // 6. Documented prevention condition overlap
    const preventionTokens = tokenize(incident.preventionMeasures.join(' '));
    const prevOverlap = computeOverlapRatio(preventionTokens, issueBodyTokenSet, 4);
    signals.push({
      dimension: 'prevention',
      label: 'Documented Prevention Conditions',
      weight: weights.prevention,
      contribution: Number(((prevOverlap.ratio * weights.prevention) / totalWeight * 100).toFixed(1)),
      matchedTerms: prevOverlap.matched,
      explanation:
        prevOverlap.matched.length > 0
          ? `Issue touches mechanisms covered by historical prevention measures (${prevOverlap.matched.join(', ')}).`
          : 'No direct overlap with recorded prevention terms.'
    });

    const deterministicScore = Math.min(
      100,
      Math.round(signals.reduce((sum, sig) => sum + sig.contribution, 0))
    );

    const activeSignals = signals.filter((s) => s.matchedTerms.length > 0);
    if (activeSignals.length === 0) {
      continue;
    }

    const distinctMatchedTerms = new Set(
      activeSignals.flatMap((s) => s.matchedTerms.map((t) => t.toLowerCase()))
    );
    const hasComponentMatch = (signals.find((s) => s.dimension === 'component')?.matchedTerms.length ?? 0) > 0;
    if (!hasComponentMatch && distinctMatchedTerms.size < 2) {
      continue;
    }

    const matchStrength = classifyMatchStrength(deterministicScore, settings);
    if (matchStrength === 'No Relevant Match Found') {
      continue;
    }

    const evidence: string[] = activeSignals.map((s) => `${s.label}: ${s.explanation}`);
    const reasonSummary = activeSignals
      .sort((a, b) => b.contribution - a.contribution)
      .slice(0, 2)
      .map((s) => s.explanation)
      .join(' ');

    matches.push({
      incidentId: incident.id,
      incidentTitle: incident.title,
      affectedService: incident.affectedService,
      affectedComponent: incident.affectedComponent,
      category: incident.category,
      severity: incident.severity,
      matchStrength,
      deterministicScore,
      signals,
      reasonSummary,
      evidence,
      historicalPreventionMeasures: incident.preventionMeasures,
      originalUrl: incident.originalUrl,
      sourcePageId: incident.sourcePageId,
      isSynthetic: incident.isSynthetic
    });
  }

  return matches
    .sort((a, b) => b.deterministicScore - a.deterministicScore)
    .slice(0, settings.maxMatchesPerAssessment);
}
