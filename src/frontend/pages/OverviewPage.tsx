import { useEffect, useState } from 'react';
import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import { getDashboardOverview } from '../services/bridge.ts';
import type { DashboardOverview, NavTab } from '../types/index.js';
import { IncidentStatusLozenge, SeverityLozenge } from '../components/StatusLozenge.tsx';

interface OverviewPageProps {
  onNavigate: (tab: NavTab) => void;
}

export function OverviewPage({ onNavigate }: OverviewPageProps) {
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getDashboardOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return <div className="cg-card cg-muted">Loading ContextGuard AI telemetry from Forge Storage...</div>;
  }

  if (error || !overview) {
    return (
      <SectionMessage appearance="error" title="Unable to load overview">
        <p>{error || 'Unknown error'}</p>
        <div style={{ marginTop: 8 }}>
          <Button appearance="default" onClick={load}>
            Retry
          </Button>
        </div>
      </SectionMessage>
    );
  }

  return (
    <div className="cg-stack">
      <div className="cg-section-header">
        <div>
          <h2 className="cg-section-title">Release Readiness &amp; Incident Intelligence Overview</h2>
          <p className="cg-subtitle">
            Live operational metrics computed directly from indexed Forge Storage records.
          </p>
        </div>
        <div className="cg-row">
          <Button appearance="default" onClick={() => onNavigate('incidents')}>
            Manage Incident Library
          </Button>
          <Button appearance="primary" onClick={() => onNavigate('assessments')}>
            Assess a Jira Issue
          </Button>
        </div>
      </div>

      {overview.syncMetadata.syntheticIncidentCount > 0 && (
        <SectionMessage appearance="information" title="Synthetic Demo Records Active">
          <p>
            {overview.syncMetadata.syntheticIncidentCount} clearly labeled{' '}
            <strong>SYNTHETIC DEMO</strong> incident(s) are currently loaded alongside{' '}
            {overview.syncMetadata.importedPageCount} real incident record(s). Remove demo data
            anytime from Settings or the Incident Library.
          </p>
        </SectionMessage>
      )}

      <div className="cg-grid-metrics">
        <div className="cg-card">
          <div className="cg-metric-label">Total Indexed Incidents</div>
          <div className="cg-metric-value">{overview.totalIndexedIncidents}</div>
          <div className="cg-metric-sub">
            {overview.approvedIncidents} approved • {overview.draftIncidents} pending review
          </div>
        </div>

        <div className="cg-card">
          <div className="cg-metric-label">Assessments Performed</div>
          <div className="cg-metric-value">{overview.totalAssessments}</div>
          <div className="cg-metric-sub">
            Across Jira issues analyzed by ContextGuard
          </div>
        </div>

        <div className="cg-card">
          <div className="cg-metric-label">Relevant Historical Matches</div>
          <div className="cg-metric-value">{overview.relevantHistoricalMatches}</div>
          <div className="cg-metric-sub">
            Assessments linked to prior failure patterns
          </div>
        </div>

        <div className="cg-card">
          <div className="cg-metric-label">Pending Prevention Reviews</div>
          <div className="cg-metric-value">{overview.pendingPreventionReviews}</div>
          <div className="cg-metric-sub">
            {overview.totalSubtasksCreated} safeguard subtask(s) created in Jira
          </div>
        </div>
      </div>

      <div className="cg-grid-2">
        <div className="cg-card">
          <div className="cg-between" style={{ marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>Recent Activity</h3>
            <Button appearance="subtle" onClick={load}>
              Refresh
            </Button>
          </div>
          {overview.recentActivities.length === 0 ? (
            <div className="cg-muted">
              No activity recorded yet. Import a Confluence incident or assess a Jira issue to get
              started.
            </div>
          ) : (
            <div className="cg-stack-sm">
              {overview.recentActivities.map((act) => (
                <div key={act.id} className="cg-card-compact">
                  <div className="cg-between">
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{act.title}</div>
                    <span className="cg-muted" style={{ fontSize: 11 }}>
                      {new Date(act.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <div className="cg-muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {act.subtitle}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="cg-card">
          <div className="cg-between" style={{ marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>Recently Indexed Incidents</h3>
            <Button appearance="subtle" onClick={() => onNavigate('incidents')}>
              View All
            </Button>
          </div>
          {overview.recentIncidents.length === 0 ? (
            <div className="cg-muted">
              No historical incidents indexed yet. Import from Confluence or load synthetic demo
              records to evaluate matching.
            </div>
          ) : (
            <div className="cg-stack-sm">
              {overview.recentIncidents.map((inc) => (
                <div key={inc.id} className="cg-card-compact">
                  <div className="cg-row" style={{ marginBottom: 4 }}>
                    <IncidentStatusLozenge status={inc.status} />
                    <SeverityLozenge severity={inc.severity} />
                    {inc.isSynthetic && (
                      <Lozenge appearance="new" isBold>
                        SYNTHETIC DEMO
                      </Lozenge>
                    )}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{inc.title}</div>
                  <div className="cg-muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {inc.affectedComponent} • {inc.category} • Source {inc.sourcePageId}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
