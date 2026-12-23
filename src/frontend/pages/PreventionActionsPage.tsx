import { useEffect, useState } from 'react';
import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import { listAuditRecords } from '../services/bridge.ts';
import type { AuditRecord } from '../types/index.js';

export function PreventionActionsPage() {
  const [audits, setAudits] = useState<AuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [issueFilter, setIssueFilter] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listAuditRecords(issueFilter.trim() || undefined);
      setAudits(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load prevention audit trail.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const decisionBadge = (decision: AuditRecord['decision']) => {
    switch (decision) {
      case 'approved-subtasks':
        return <Lozenge appearance="success" isBold>SUBTASKS CREATED</Lozenge>;
      case 'partial-failure':
        return <Lozenge appearance="moved" isBold>PARTIAL FAILURE</Lozenge>;
      case 'acknowledged-no-subtasks':
      default:
        return <Lozenge appearance="inprogress">ACKNOWLEDGED</Lozenge>;
    }
  };

  return (
    <div className="cg-stack">
      <div className="cg-section-header">
        <div>
          <h2 className="cg-section-title">Prevention Actions &amp; Audit Trail</h2>
          <p className="cg-subtitle">
            Traceable history of developer safeguard decisions, evidence, and created Jira subtasks.
          </p>
        </div>
        <div className="cg-row">
          <input
            className="cg-input"
            style={{ width: 200 }}
            placeholder="Filter by Issue Key..."
            value={issueFilter}
            onChange={(e) => setIssueFilter(e.target.value.toUpperCase())}
          />
          <Button appearance="default" onClick={load}>
            Filter
          </Button>
        </div>
      </div>

      {error && (
        <SectionMessage appearance="error" title="Error loading audit trail">
          <p>{error}</p>
        </SectionMessage>
      )}

      {loading ? (
        <div className="cg-card cg-muted">Loading prevention audit trail...</div>
      ) : audits.length === 0 ? (
        <div className="cg-card">
          <SectionMessage appearance="information" title="No prevention actions recorded yet">
            <p>
              Run a risk assessment on a Jira issue and apply a safeguard checklist to see full audit
              records here.
            </p>
          </SectionMessage>
        </div>
      ) : (
        <div className="cg-stack">
          {audits.map((audit) => (
            <div key={audit.id} className="cg-card">
              <div className="cg-between" style={{ marginBottom: 8 }}>
                <div className="cg-row">
                  <span className="cg-mono" style={{ fontWeight: 700, fontSize: 15 }}>
                    {audit.issueKey}
                  </span>
                  {decisionBadge(audit.decision)}
                </div>
                <span className="cg-muted" style={{ fontSize: 12 }}>
                  {new Date(audit.createdAt).toLocaleString()}
                </span>
              </div>

              <div className="cg-grid-2">
                <div>
                  <div className="cg-label">Matched Incidents</div>
                  {audit.matchedIncidentTitles.length > 0 ? (
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13 }}>
                      {audit.matchedIncidentTitles.map((title, i) => (
                        <li key={i}>{title}</li>
                      ))}
                    </ul>
                  ) : (
                    <div className="cg-muted">Direct safeguard checklist (no linked match)</div>
                  )}
                </div>

                <div>
                  <div className="cg-label">Recommended Safeguards</div>
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13 }}>
                    {audit.recommendedSafeguards.map((sg, i) => (
                      <li key={i}>{sg}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {audit.createdSubtasks.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div className="cg-label">Created Jira Subtasks</div>
                  <div className="cg-row">
                    {audit.createdSubtasks.map((st) => (
                      <Lozenge key={st.key} appearance="success">
                        {st.key}: {st.summary}
                      </Lozenge>
                    ))}
                  </div>
                </div>
              )}

              {audit.failedSubtasks.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <SectionMessage appearance="warning" title="Failed Subtask Operations">
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                      {audit.failedSubtasks.map((f, idx) => (
                        <li key={idx}>
                          {f.summary}: {f.error}
                        </li>
                      ))}
                    </ul>
                  </SectionMessage>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
