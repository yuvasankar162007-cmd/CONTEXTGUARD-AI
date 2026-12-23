export type IncidentStatus = 'draft' | 'approved' | 'archived';

export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low' | 'unknown';

export interface ExtractionMetadata {
  source: 'confluence-page' | 'manual' | 'synthetic-demo';
  extractedFields: string[];
  missingFields: string[];
  parserNotes: string[];
  extractedAt: string;
}

export interface IncidentRecord {
  id: string;
  title: string;
  affectedService: string;
  affectedComponent: string;
  category: string;
  severity: IncidentSeverity;
  failureTrigger: string;
  rootCause: string;
  impact: string;
  detectionMethod: string;
  resolution: string;
  preventionMeasures: string[];
  technicalKeywords: string[];
  originalUrl: string;
  sourcePageId: string;
  sourceSpaceId?: string;
  status: IncidentStatus;
  isSynthetic: boolean;
  extractionMetadata: ExtractionMetadata;
  importedAt: string;
  updatedAt: string;
  approvedAt?: string;
}

export interface RelatedJiraIssueSummary {
  key: string;
  summary: string;
  status: string;
  issueType: string;
}

export interface JiraIssueContext {
  issueKey: string;
  issueId: string;
  summary: string;
  description: string;
  issueType: string;
  projectKey: string;
  projectName: string;
  components: string[];
  labels: string[];
  priority: string;
  status: string;
  url: string;
  updatedAt: string;
  relatedUnresolvedIssues: RelatedJiraIssueSummary[];
}

export type MatchStrength =
  | 'Strong Match'
  | 'Moderate Match'
  | 'Weak Match'
  | 'No Relevant Match Found';

export type MatchDimension =
  | 'component'
  | 'service'
  | 'keywords'
  | 'failureTrigger'
  | 'description'
  | 'prevention';

export interface MatchSignal {
  dimension: MatchDimension;
  label: string;
  weight: number;
  contribution: number;
  matchedTerms: string[];
  explanation: string;
}

export interface IncidentMatch {
  incidentId: string;
  incidentTitle: string;
  affectedService: string;
  affectedComponent: string;
  category: string;
  severity: IncidentSeverity;
  matchStrength: MatchStrength;
  /** Deterministic weighted similarity index (0-100). Not a statistical failure probability. */
  deterministicScore: number;
  signals: MatchSignal[];
  reasonSummary: string;
  evidence: string[];
  historicalPreventionMeasures: string[];
  originalUrl: string;
  sourcePageId: string;
  isSynthetic: boolean;
}

export type AssessmentOutcome =
  | 'REVIEW REQUIRED'
  | 'ADDITIONAL INFORMATION NEEDED'
  | 'NO RELEVANT PATTERN FOUND';

export interface SafeguardItem {
  id: string;
  title: string;
  description: string;
  sourceIncidentId: string;
  sourceIncidentTitle: string;
  origin: 'extracted-prevention' | 'recommended-verification';
  selected: boolean;
}

export interface AssessmentExplanation {
  detected: string;
  relevantIncidents: string[];
  whyRelevant: string;
  supportingEvidence: string[];
  developerReviewItems: string[];
  safetyNotice: string;
}

export interface MatchingWeights {
  component: number;
  service: number;
  keywords: number;
  failureTrigger: number;
  description: number;
  prevention: number;
}

export interface MatchThresholds {
  strongMatchMin: number;
  moderateMatchMin: number;
  weakMatchMin: number;
}

export interface AppSettings {
  weights: MatchingWeights;
  thresholds: MatchThresholds;
  requireDescriptionMinChars: number;
  maxMatchesPerAssessment: number;
}

export interface AssessmentRecord {
  id: string;
  issueKey: string;
  issueSummary: string;
  projectKey: string;
  outcome: AssessmentOutcome;
  topMatchStrength: MatchStrength;
  issueSnapshot: JiraIssueContext;
  matches: IncidentMatch[];
  explanation: AssessmentExplanation;
  missingInformationFlags: string[];
  suggestedSafeguards: SafeguardItem[];
  assessedAt: string;
  weightsUsed: MatchingWeights;
}

export interface CreatedSubtaskResult {
  key: string;
  id: string;
  summary: string;
  url?: string;
}

export interface FailedSubtaskResult {
  summary: string;
  error: string;
}

export interface AuditRecord {
  id: string;
  assessmentId: string;
  issueKey: string;
  matchedIncidentIds: string[];
  matchedIncidentTitles: string[];
  assessmentDate: string;
  supportingEvidence: string[];
  recommendedSafeguards: string[];
  decision: 'approved-subtasks' | 'acknowledged-no-subtasks' | 'partial-failure';
  createdSubtasks: CreatedSubtaskResult[];
  failedSubtasks: FailedSubtaskResult[];
  createdAt: string;
}

export interface SyncMetadata {
  lastConfluenceImportAt?: string;
  lastAssessmentAt?: string;
  lastSubtaskCreationAt?: string;
  importedPageCount: number;
  syntheticIncidentCount: number;
}

export interface RecentActivityItem {
  id: string;
  type: 'assessment' | 'incident-import' | 'subtask-created' | 'incident-approved';
  title: string;
  subtitle: string;
  timestamp: string;
  issueKey?: string;
}

export interface DashboardOverview {
  totalIndexedIncidents: number;
  approvedIncidents: number;
  draftIncidents: number;
  totalAssessments: number;
  relevantHistoricalMatches: number;
  pendingPreventionReviews: number;
  totalSubtasksCreated: number;
  recentActivities: RecentActivityItem[];
  recentIncidents: IncidentRecord[];
  syncMetadata: SyncMetadata;
}

export interface IntegrationDiagnostics {
  jiraConnected: boolean;
  jiraMessage: string;
  confluenceConnected: boolean;
  confluenceMessage: string;
  teamworkGraphStatus: 'not-configured';
  teamworkGraphMessage: string;
  checkedAt: string;
}

export interface ResolverResponse<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: string;
  };
}
