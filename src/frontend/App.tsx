import { useEffect, useState } from 'react';
import Banner from '@atlaskit/banner';
import Button from '@atlaskit/button/new';
import { PRODUCT_NAME, PRODUCT_TAGLINE } from '../shared/constants/index.js';
import { IssuePanelView } from './components/IssuePanelView.tsx';
import { IncidentLibraryPage } from './pages/IncidentLibraryPage.tsx';
import { OverviewPage } from './pages/OverviewPage.tsx';
import { PreventionActionsPage } from './pages/PreventionActionsPage.tsx';
import { RiskAssessmentsPage } from './pages/RiskAssessmentsPage.tsx';
import { RovoAssistantPage } from './pages/RovoAssistantPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { enableAtlassianTheme, getContextInfo, isStandaloneBrowser } from './services/bridge.ts';
import type { AppContextInfo, NavTab } from './types/index.js';

const NAV_TABS: Array<{ id: NavTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'incidents', label: 'Incident Library' },
  { id: 'assessments', label: 'Risk Assessments' },
  { id: 'preventions', label: 'Prevention Actions' },
  { id: 'rovo', label: 'Rovo Assistant' },
  { id: 'settings', label: 'Settings' }
];

export default function App() {
  const [context, setContext] = useState<AppContextInfo | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [localViewMode, setLocalViewMode] = useState<'global' | 'panel'>('global');
  const [localIssueKey, setLocalIssueKey] = useState('PAY-142');
  const standalone = isStandaloneBrowser();

  useEffect(() => {
    enableAtlassianTheme();
    getContextInfo().then(setContext);
  }, []);

  if (!context) {
    return (
      <div className="cg-shell" style={{ padding: 24 }}>
        <div className="cg-card cg-muted">Initializing ContextGuard AI...</div>
      </div>
    );
  }

  const isIssuePanel =
    context.moduleKey === 'contextguard-issue-panel' ||
    Boolean(context.issueKey) ||
    (standalone && localViewMode === 'panel');

  if (isIssuePanel) {
    const panelContext: AppContextInfo = standalone
      ? { moduleKey: 'contextguard-issue-panel', issueKey: localIssueKey }
      : context;

    return (
      <div>
        {standalone && (
          <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--cg-border)', background: 'var(--cg-surface-sunken)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className="cg-muted" style={{ fontSize: 12 }}>
              <strong>Local Evaluation Mode</strong> — Previewing Jira Issue Panel ({localIssueKey})
            </span>
            <div className="cg-row">
              <select
                className="cg-select"
                style={{ width: 120, padding: '4px 8px', fontSize: 12 }}
                value={localIssueKey}
                onChange={(e) => setLocalIssueKey(e.target.value)}
              >
                <option value="PAY-142">PAY-142</option>
                <option value="ORD-208">ORD-208</option>
                <option value="UI-45">UI-45</option>
              </select>
              <Button appearance="subtle" onClick={() => setLocalViewMode('global')}>
                Back to Global App
              </Button>
            </div>
          </div>
        )}
        <IssuePanelView context={panelContext} />
      </div>
    );
  }

  return (
    <div className="cg-shell">
      {standalone && (
        <Banner appearance="announcement">
          LOCAL EVALUATION MODE: Running real ContextGuard backend engines with in-memory storage and synthetic fixtures (Sample Jira keys: PAY-142, ORD-208, UI-45 • Sample Confluence pages: 554433, 554434).
        </Banner>
      )}
      <header className="cg-topbar">
        <div className="cg-brand">
          <div className="cg-brand-mark" aria-hidden="true">
            CG
          </div>
          <div>
            <div className="cg-brand-title">{PRODUCT_NAME}</div>
            <div className="cg-brand-tagline">{PRODUCT_TAGLINE}</div>
          </div>
        </div>
        <div className="cg-row">
          {standalone && (
            <Button appearance="default" onClick={() => setLocalViewMode('panel')}>
              Preview Jira Issue Panel
            </Button>
          )}
          <div className="cg-muted" style={{ fontSize: 12 }}>
            Incident-Informed Change Intelligence &amp; Release Readiness
          </div>
        </div>
      </header>

      <nav className="cg-nav" aria-label="Main Navigation">
        {NAV_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`cg-nav-item ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <main className="cg-main">
        {activeTab === 'overview' && <OverviewPage onNavigate={setActiveTab} />}
        {activeTab === 'incidents' && <IncidentLibraryPage />}
        {activeTab === 'assessments' && <RiskAssessmentsPage />}
        {activeTab === 'preventions' && <PreventionActionsPage />}
        {activeTab === 'rovo' && <RovoAssistantPage />}
        {activeTab === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
