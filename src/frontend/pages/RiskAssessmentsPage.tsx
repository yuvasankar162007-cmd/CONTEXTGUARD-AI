import { useEffect, useState } from 'react';
import Button from '@atlaskit/button/new';
import SectionMessage from '@atlaskit/section-message';
import { EvidenceCard } from '../components/EvidenceCard.tsx';
import { SafeguardChecklistModal } from '../components/SafeguardChecklistModal.tsx';
import { MatchStrengthLozenge, OutcomeLozenge } from '../components/StatusLozenge.tsx';
import {
  acknowledgeAssessment,
  assessJiraIssue,
  listAssessments
} from '../services/bridge.ts';
import type { AssessmentRecord, AuditRecord } from '../types/index.js';

export function RiskAssessmentsPage() {
  const [issueKeyInput, setIssueKeyInput] = useState('');
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [selected, setSelected] = useState<AssessmentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [assessing, setAssessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auditMessage, setAuditMessage] = useState<string | null>(null);
  const [showSafeguardModal, setShowSafeguardModal] = useState(false);

  const loadHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listAssessments();
      setAssessments(list);
      if (list.length > 0 && !selected) {
        setSelected(list[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load assessments.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleAssess = async () => {
    setAssessing(true);
    setError(null);
    setAuditMessage(null);
    try {
      const result = await assessJiraIssue(issueKeyInput.trim());
      setSelected(result);
      setAssessments((prev) => [result, ...prev.filter((a) => a.id !== result.id)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assess Jira issue.');
    } finally {
      setAssessing(false);
    }
  };

  const handleAcknowledge = async (assessment: AssessmentRecord) => {
    setError(null);
    try {
      const audit = await acknowledgeAssessment({
        issueKey: assessment.issueKey,
        assessmentId: assessment.id,
        note: 'Reviewed in Risk Assessments screen without creating subtasks.'
      });
      setAuditMessage(`Recorded acknowledgement audit (${audit.id}) for ${assessment.issueKey}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record acknowledgement.');
    }
  };

  return (
    <div className="cg-stack">
      <div className="cg-section-header">
        <div>
          <h2 className="cg-section-title">Risk Assessments &amp; Context Intelligence</h2>
          <p className="cg-subtitle">
            Analyze any Jira issue against approved historical incident patterns with traceable
            evidence.
          </p>
        </div>
      </div>

      <div className="cg-card">
        <div className="cg-row">
          <div style={{ flex: '1 1 260px' }}>
            <input
              className="cg-input"
              placeholder="Enter Jira Issue Key (e.g., PAY-142)"
              value={issueKeyInput}
              onChange={(e) => setIssueKeyInput(e.target.value.toUpperCase())}
            />
          </div>
          <Button
            appearance="primary"
            onClick={handleAssess}
            isLoading={assessing}
            isDisabled={assessing || !issueKeyInput.trim()}
          >
            Assess Jira Issue
          </Button>
          <Button appearance="subtle" onClick={loadHistory} isDisabled={loading}>
            Refresh History
          </Button>
        </div>
      </div>

      {error && (
        <SectionMessage appearance="error" title="Assessment Error">
          <p>{error}</p>
        </SectionMessage>
      )}

      {auditMessage && (
        <SectionMessage appearance="success" title="Audit Trail Updated">
          <p>{auditMessage}</p>
        </SectionMessage>
      )}

      <div className="cg-grid-2" style={{ gridTemplateColumns: 'minmax(280px, 1fr) minmax(420px, 2fr)' }}>
        <div className="cg-card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>
            Assessment History ({assessments.length})
          </h3>
          {loading ? (
            <div className="cg-muted">Loading assessment history...</div>
          ) : assessments.length === 0 ? (
            <div className="cg-muted">
              No assessments performed yet. Enter a Jira issue key above to analyze its context.
            </div>
          ) : (
            <div className="cg-stack-sm">
              {assessments.map((a) => {
                const isActive = selected?.id === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelected(a)}
                    className="cg-card-compact"
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      borderColor: isActive ? '#0c66e4' : undefined,
                      backgroundColor: isActive ? 'var(--cg-accent-bg)' : undefined
                    }}
                  >
                    <div className="cg-between" style={{ marginBottom: 4 }}>
                      <strong className="cg-mono">{a.issueKey}</strong>
                      <OutcomeLozenge outcome={a.outcome} />
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }}>
                      {a.issueSummary}
                    </div>
                    <div className="cg-muted" style={{ fontSize: 11 }}>
                      {a.topMatchStrength} • {new Date(a.assessedAt).toLocaleString()}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="cg-stack">
          {!selected ? (
            <div className="cg-card cg-muted">
              Select an assessment from history or run a new Jira issue assessment.
            </div>
          ) : (
            <>
              <div className="cg-card">
                <div className="cg-between">
                  <div>
                    <div className="cg-row" style={{ marginBottom: 6 }}>
                      <span className="cg-mono" style={{ fontWeight: 700, fontSize: 15 }}>
                        {selected.issueKey}
                      </span>
                      <OutcomeLozenge outcome={selected.outcome} />
                      <MatchStrengthLozenge strength={selected.topMatchStrength} />
                    </div>
                    <h3 style={{ margin: '0 0 4px', fontSize: 17 }}>{selected.issueSummary}</h3>
                    <div className="cg-muted">
                      Project: {selected.projectKey} • Components:{' '}
                      {selected.issueSnapshot.components.join(', ') || 'None'} • Assessed:{' '}
                      {new Date(selected.assessedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="cg-row">
                    <Button
                      appearance="subtle"
                      onClick={() => handleAcknowledge(selected)}
                    >
                      Acknowledge Review
                    </Button>
                    {selected.suggestedSafeguards.length > 0 && (
                      <Button
                        appearance="primary"
                        onClick={() => setShowSafeguardModal(true)}
                      >
                        APPLY SAFEGUARD CHECKLIST
                      </Button>
                    )}
                  </div>
                </div>

                <hr className="cg-divider" />

                <div className="cg-stack-sm">
                  <div>
                    <div className="cg-label">What Was Detected</div>
                    <div style={{ fontSize: 14 }}>{selected.explanation.detected}</div>
                  </div>
                  <div>
                    <div className="cg-label">Why It Is Relevant</div>
                    <div style={{ fontSize: 14 }}>{selected.explanation.whyRelevant}</div>
                  </div>

                  {selected.missingInformationFlags.length > 0 && (
                    <SectionMessage appearance="warning" title="Information Gaps Detected">
                      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                        {selected.missingInformationFlags.map((f, idx) => (
                          <li key={idx}>{f}</li>
                        ))}
                      </ul>
                    </SectionMessage>
                  )}

                  {selected.issueSnapshot.relatedUnresolvedIssues.length > 0 && (
                    <div>
                      <div className="cg-label">Unresolved Related Jira Issues</div>
                      <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13 }}>
                        {selected.issueSnapshot.relatedUnresolvedIssues.map((rel) => (
                          <li key={rel.key}>
                            <strong>{rel.key}</strong> ({rel.status}): {rel.summary}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <div className="cg-label">Suggested Safeguards &amp; Developer Review Items</div>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13 }}>
                      {selected.explanation.developerReviewItems.map((item, idx) => (
                        <li key={idx} style={{ marginBottom: 3 }}>
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <SectionMessage appearance="information">
                    <p style={{ fontSize: 12 }}>{selected.explanation.safetyNotice}</p>
                  </SectionMessage>
                </div>
              </div>

              {selected.matches.length > 0 && (
                <div className="cg-stack">
                  <h3 style={{ margin: 0, fontSize: 15 }}>
                    Matched Historical Incidents ({selected.matches.length})
                  </h3>
                  {selected.matches.map((match) => (
                    <EvidenceCard key={match.incidentId} match={match} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {showSafeguardModal && selected && (
        <SafeguardChecklistModal
          assessment={selected}
          onClose={() => setShowSafeguardModal(false)}
          onCompleted={(audit: AuditRecord) => {
            setShowSafeguardModal(false);
            setAuditMessage(
              `Audit ${audit.id}: Created ${audit.createdSubtasks.length} subtask(s) on ${audit.issueKey} (${audit.createdSubtasks.map((s) => s.key).join(', ') || 'none'}).`
            );
          }}
        />
      )}
    </div>
  );
}
