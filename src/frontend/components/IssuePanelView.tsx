import { useEffect, useState } from 'react';
import Button from '@atlaskit/button/new';
import SectionMessage from '@atlaskit/section-message';
import {
  assessJiraIssue,
  getLatestAssessmentForIssue
} from '../services/bridge.ts';
import type { AppContextInfo, AssessmentRecord, AuditRecord } from '../types/index.js';
import { EvidenceCard } from './EvidenceCard.tsx';
import { SafeguardChecklistModal } from './SafeguardChecklistModal.tsx';
import { MatchStrengthLozenge, OutcomeLozenge } from './StatusLozenge.tsx';

interface IssuePanelViewProps {
  context: AppContextInfo;
}

export function IssuePanelView({ context }: IssuePanelViewProps) {
  const [assessment, setAssessment] = useState<AssessmentRecord | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSafeguardModal, setShowSafeguardModal] = useState(false);
  const [auditResult, setAuditResult] = useState<AuditRecord | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingInitial(true);
    getLatestAssessmentForIssue(context.issueKey)
      .then((res) => {
        if (active) setAssessment(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load assessment.');
      })
      .finally(() => {
        if (active) setLoadingInitial(false);
      });
    return () => {
      active = false;
    };
  }, [context.issueKey]);

  const handleCheckContext = async () => {
    setChecking(true);
    setError(null);
    setAuditResult(null);
    try {
      const result = await assessJiraIssue(context.issueKey);
      setAssessment(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Context check failed.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="cg-panel-shell">
      <div className="cg-stack">
        <div className="cg-between">
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>
              ContextGuard AI {context.issueKey ? `• ${context.issueKey}` : ''}
            </div>
            <div className="cg-muted" style={{ fontSize: 12 }}>
              Turn Yesterday&apos;s Failures into Tomorrow&apos;s Safeguards
            </div>
          </div>
          <Button
            appearance="primary"
            onClick={handleCheckContext}
            isLoading={checking}
            isDisabled={checking}
          >
            Check Context
          </Button>
        </div>

        {error && (
          <SectionMessage appearance="error" title="Assessment Error">
            <p>{error}</p>
          </SectionMessage>
        )}

        {auditResult && (
          <SectionMessage
            appearance={auditResult.failedSubtasks.length > 0 ? 'warning' : 'success'}
            title={`Safeguard Subtasks (${auditResult.createdSubtasks.length} created)`}
          >
            {auditResult.createdSubtasks.length > 0 && (
              <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
                {auditResult.createdSubtasks.map((st) => (
                  <li key={st.key}>
                    <strong>{st.key}</strong> — {st.summary}
                  </li>
                ))}
              </ul>
            )}
            {auditResult.failedSubtasks.length > 0 && (
              <p>
                Failed ({auditResult.failedSubtasks.length}):{' '}
                {auditResult.failedSubtasks.map((f) => `${f.summary}: ${f.error}`).join('; ')}
              </p>
            )}
          </SectionMessage>
        )}

        {loadingInitial ? (
          <div className="cg-card-compact cg-muted">Loading latest context assessment...</div>
        ) : !assessment ? (
          <SectionMessage appearance="information" title="Ready to analyze this Jira issue">
            <p>
              Click <strong>Check Context</strong> to compare this issue&apos;s components,
              summary, and description against approved historical Confluence incidents.
            </p>
          </SectionMessage>
        ) : (
          <div className="cg-stack">
            <div className="cg-card-compact">
              <div className="cg-between" style={{ marginBottom: 8 }}>
                <div className="cg-row">
                  <OutcomeLozenge outcome={assessment.outcome} />
                  <MatchStrengthLozenge strength={assessment.topMatchStrength} />
                </div>
                <span className="cg-muted" style={{ fontSize: 11 }}>
                  {new Date(assessment.assessedAt).toLocaleString()}
                </span>
              </div>

              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                {assessment.explanation.detected}
              </div>
              <div className="cg-muted" style={{ fontSize: 12, lineHeight: 1.45 }}>
                {assessment.explanation.whyRelevant}
              </div>

              {assessment.missingInformationFlags.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <SectionMessage appearance="warning" title="Missing Context">
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12 }}>
                      {assessment.missingInformationFlags.map((flag, i) => (
                        <li key={i}>{flag}</li>
                      ))}
                    </ul>
                  </SectionMessage>
                </div>
              )}
            </div>

            {assessment.matches.length > 0 && (
              <div className="cg-stack-sm">
                <div className="cg-label">Related Historical Incidents ({assessment.matches.length})</div>
                {assessment.matches.map((match) => (
                  <EvidenceCard key={match.incidentId} match={match} compact />
                ))}
              </div>
            )}

            {assessment.suggestedSafeguards.length > 0 && (
              <div className="cg-card-compact">
                <div className="cg-between" style={{ marginBottom: 8 }}>
                  <div className="cg-label" style={{ marginBottom: 0 }}>
                    Prevention Recommendations ({assessment.suggestedSafeguards.length})
                  </div>
                  <Button
                    appearance="primary"
                    onClick={() => setShowSafeguardModal(true)}
                  >
                    Create Subtasks
                  </Button>
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                  {assessment.suggestedSafeguards.map((sg) => (
                    <li key={sg.id} style={{ marginBottom: 4 }}>
                      {sg.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="cg-muted" style={{ fontSize: 11, lineHeight: 1.4 }}>
              {assessment.explanation.safetyNotice}
            </div>
          </div>
        )}
      </div>

      {showSafeguardModal && assessment && (
        <SafeguardChecklistModal
          assessment={assessment}
          onClose={() => setShowSafeguardModal(false)}
          onCompleted={(audit) => {
            setAuditResult(audit);
            setShowSafeguardModal(false);
          }}
        />
      )}
    </div>
  );
}
