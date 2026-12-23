export * from '../../shared/types/index.js';

export type NavTab =
  | 'overview'
  | 'incidents'
  | 'assessments'
  | 'preventions'
  | 'rovo'
  | 'settings';

export interface AppContextInfo {
  moduleKey: string;
  issueKey?: string;
  issueId?: string;
  projectKey?: string;
  accountId?: string;
}
