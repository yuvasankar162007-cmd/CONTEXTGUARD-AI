import { createResolverHandler } from './backend/resolvers/index.js';

export const handler = createResolverHandler();

export {
  findHistoricalIncidentsAction,
  assessJiraIssueAction,
  retrieveAssessmentEvidenceAction,
  generateSafeguardChecklistAction,
  createSafeguardSubtasksAction
} from './backend/rovo/actions.js';
