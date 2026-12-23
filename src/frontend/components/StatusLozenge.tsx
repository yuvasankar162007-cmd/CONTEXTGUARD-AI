import Lozenge from '@atlaskit/lozenge';
import type {
  AssessmentOutcome,
  IncidentSeverity,
  IncidentStatus,
  MatchStrength
} from '../types/index.js';

export function OutcomeLozenge({ outcome }: { outcome: AssessmentOutcome }) {
  switch (outcome) {
    case 'REVIEW REQUIRED':
      return <Lozenge appearance="removed" isBold>{outcome}</Lozenge>;
    case 'ADDITIONAL INFORMATION NEEDED':
      return <Lozenge appearance="moved" isBold>{outcome}</Lozenge>;
    case 'NO RELEVANT PATTERN FOUND':
    default:
      return <Lozenge appearance="inprogress" isBold>{outcome}</Lozenge>;
  }
}

export function MatchStrengthLozenge({ strength }: { strength: MatchStrength }) {
  switch (strength) {
    case 'Strong Match':
      return <Lozenge appearance="removed" isBold>{strength}</Lozenge>;
    case 'Moderate Match':
      return <Lozenge appearance="moved" isBold>{strength}</Lozenge>;
    case 'Weak Match':
      return <Lozenge appearance="default">{strength}</Lozenge>;
    case 'No Relevant Match Found':
    default:
      return <Lozenge appearance="inprogress">{strength}</Lozenge>;
  }
}

export function SeverityLozenge({ severity }: { severity: IncidentSeverity }) {
  switch (severity) {
    case 'critical':
      return <Lozenge appearance="removed" isBold>CRITICAL</Lozenge>;
    case 'high':
      return <Lozenge appearance="moved" isBold>HIGH</Lozenge>;
    case 'medium':
      return <Lozenge appearance="inprogress">MEDIUM</Lozenge>;
    case 'low':
      return <Lozenge appearance="success">LOW</Lozenge>;
    default:
      return <Lozenge appearance="default">UNKNOWN</Lozenge>;
  }
}

export function IncidentStatusLozenge({ status }: { status: IncidentStatus }) {
  switch (status) {
    case 'approved':
      return <Lozenge appearance="success" isBold>APPROVED</Lozenge>;
    case 'draft':
      return <Lozenge appearance="moved">PENDING REVIEW</Lozenge>;
    case 'archived':
    default:
      return <Lozenge appearance="default">ARCHIVED</Lozenge>;
  }
}
