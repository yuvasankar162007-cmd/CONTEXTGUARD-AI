import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_SETTINGS } from '../../src/shared/constants/index.js';
import {
  AppError,
  parseConfluencePageId,
  validateJiraIssueKey,
  validateSettings
} from '../../src/backend/utils/validation.js';

describe('Input & Reference Validation', () => {
  it('parses numeric Confluence page IDs and full URLs', () => {
    expect(parseConfluencePageId('12345678').pageId).toBe('12345678');
    expect(
      parseConfluencePageId(
        'https://team.atlassian.net/wiki/spaces/OPS/pages/98765432/Postmortem-Title'
      ).pageId
    ).toBe('98765432');
    expect(
      parseConfluencePageId('https://team.atlassian.net/wiki/pages/viewpage.action?pageId=445566')
        .pageId
    ).toBe('445566');
  });

  it('rejects malformed Confluence references', () => {
    expect(() => parseConfluencePageId('')).toThrow(AppError);
    expect(() => parseConfluencePageId('not-a-url')).toThrow(AppError);
    expect(() => parseConfluencePageId('https://team.atlassian.net/wiki/spaces/OPS')).toThrow(
      AppError
    );
  });

  it('validates and normalizes Jira issue keys', () => {
    expect(validateJiraIssueKey('pay-142')).toBe('PAY-142');
    expect(validateJiraIssueKey('  ENG_CORE-99 ')).toBe('ENG_CORE-99');
    expect(() => validateJiraIssueKey('INVALID')).toThrow(AppError);
  });

  it('enforces valid matching weights and threshold ordering', () => {
    const valid = validateSettings(
      {
        weights: { ...DEFAULT_APP_SETTINGS.weights, component: 40 },
        thresholds: { weakMatchMin: 15, moderateMatchMin: 35, strongMatchMin: 65 }
      },
      DEFAULT_APP_SETTINGS
    );
    expect(valid.weights.component).toBe(40);

    expect(() =>
      validateSettings(
        { thresholds: { weakMatchMin: 50, moderateMatchMin: 30, strongMatchMin: 70 } },
        DEFAULT_APP_SETTINGS
      )
    ).toThrow(AppError);
  });
});
