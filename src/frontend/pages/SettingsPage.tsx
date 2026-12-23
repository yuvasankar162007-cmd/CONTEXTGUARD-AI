import { useEffect, useState } from 'react';
import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import {
  clearSyntheticDemoIncidents,
  getSettings,
  runDiagnostics,
  saveSettings
} from '../services/bridge.ts';
import type { AppSettings, IntegrationDiagnostics } from '../types/index.js';

export function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [diagnostics, setDiagnostics] = useState<IntegrationDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [checkingDiag, setCheckingDiag] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getSettings(), runDiagnostics()])
      .then(([s, d]) => {
        setSettings(s);
        setDiagnostics(d);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load settings.');
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await saveSettings(settings);
      setSettings(updated);
      setMessage('Deterministic matching weights and thresholds saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunDiagnostics = async () => {
    setCheckingDiag(true);
    setError(null);
    try {
      const res = await runDiagnostics();
      setDiagnostics(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Diagnostics failed.');
    } finally {
      setCheckingDiag(false);
    }
  };

  const handleClearDemo = async () => {
    setError(null);
    setMessage(null);
    try {
      const res = await clearSyntheticDemoIncidents();
      setMessage(`Cleared ${res.removedCount} synthetic demo incident record(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear synthetic records.');
    }
  };

  if (loading || !settings) {
    return <div className="cg-card cg-muted">Loading settings &amp; integration diagnostics...</div>;
  }

  const updateWeight = (key: keyof AppSettings['weights'], value: number) => {
    setSettings({
      ...settings,
      weights: { ...settings.weights, [key]: value }
    });
  };

  return (
    <div className="cg-stack">
      <div className="cg-section-header">
        <div>
          <h2 className="cg-section-title">Settings &amp; Atlassian Integration Diagnostics</h2>
          <p className="cg-subtitle">
            Configure deterministic matching weights, inspect Jira/Confluence permissions, and
            manage evaluation data.
          </p>
        </div>
      </div>

      {message && (
        <SectionMessage appearance="success">
          <p>{message}</p>
        </SectionMessage>
      )}
      {error && (
        <SectionMessage appearance="error" title="Settings Error">
          <p>{error}</p>
        </SectionMessage>
      )}

      <div className="cg-grid-2">
        <div className="cg-card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Deterministic Matching Weights</h3>
          <p className="cg-muted" style={{ marginTop: 0 }}>
            Weights determine relative signal contribution (0–100) in the explainable matching
            engine. Scores are deterministic similarity indicators, not probabilities.
          </p>

          <div className="cg-grid-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
            {(
              [
                ['component', 'Component Similarity'],
                ['service', 'Service Similarity'],
                ['keywords', 'Technical Keywords'],
                ['failureTrigger', 'Failure Trigger'],
                ['description', 'Description & Root Cause'],
                ['prevention', 'Prevention Conditions']
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="cg-field">
                <label className="cg-label">{label}</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  className="cg-input"
                  value={settings.weights[key]}
                  onChange={(e) => updateWeight(key, Number(e.target.value))}
                />
              </div>
            ))}
          </div>

          <hr className="cg-divider" />

          <h4 style={{ margin: '0 0 10px', fontSize: 14 }}>Match Strength Thresholds</h4>
          <div className="cg-grid-2" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <div className="cg-field">
              <label className="cg-label">Strong Match &ge;</label>
              <input
                type="number"
                className="cg-input"
                value={settings.thresholds.strongMatchMin}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    thresholds: {
                      ...settings.thresholds,
                      strongMatchMin: Number(e.target.value)
                    }
                  })
                }
              />
            </div>
            <div className="cg-field">
              <label className="cg-label">Moderate Match &ge;</label>
              <input
                type="number"
                className="cg-input"
                value={settings.thresholds.moderateMatchMin}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    thresholds: {
                      ...settings.thresholds,
                      moderateMatchMin: Number(e.target.value)
                    }
                  })
                }
              />
            </div>
            <div className="cg-field">
              <label className="cg-label">Weak Match &ge;</label>
              <input
                type="number"
                className="cg-input"
                value={settings.thresholds.weakMatchMin}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    thresholds: {
                      ...settings.thresholds,
                      weakMatchMin: Number(e.target.value)
                    }
                  })
                }
              />
            </div>
          </div>

          <div className="cg-row" style={{ marginTop: 8 }}>
            <Button
              appearance="primary"
              onClick={handleSaveSettings}
              isLoading={saving}
              isDisabled={saving}
            >
              Save Matching Configuration
            </Button>
          </div>
        </div>

        <div className="cg-stack">
          <div className="cg-card">
            <div className="cg-between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>Atlassian Product Compatibility &amp; Status</h3>
              <Button
                appearance="default"
                onClick={handleRunDiagnostics}
                isLoading={checkingDiag}
              >
                Re-check Connections
              </Button>
            </div>

            {diagnostics && (
              <div className="cg-stack-sm">
                <div className="cg-card-compact">
                  <div className="cg-between" style={{ marginBottom: 4 }}>
                    <strong>Jira Cloud (Required Primary App)</strong>
                    <Lozenge appearance={diagnostics.jiraConnected ? 'success' : 'removed'}>
                      {diagnostics.jiraConnected ? 'CONNECTED' : 'UNREACHABLE'}
                    </Lozenge>
                  </div>
                  <div className="cg-muted" style={{ fontSize: 12 }}>
                    {diagnostics.jiraMessage}
                  </div>
                </div>

                <div className="cg-card-compact">
                  <div className="cg-between" style={{ marginBottom: 4 }}>
                    <strong>Confluence Cloud (Optional Companion App)</strong>
                    <Lozenge appearance={diagnostics.confluenceConnected ? 'success' : 'moved'}>
                      {diagnostics.confluenceConnected ? 'CONNECTED' : 'NOT LINKED / NO ACCESS'}
                    </Lozenge>
                  </div>
                  <div className="cg-muted" style={{ fontSize: 12 }}>
                    {diagnostics.confluenceMessage}
                  </div>
                </div>

                <div className="cg-card-compact">
                  <div className="cg-between" style={{ marginBottom: 4 }}>
                    <strong>Teamwork Graph (Optional Advanced Feature)</strong>
                    <Lozenge appearance="default">NOT CONFIGURED</Lozenge>
                  </div>
                  <div className="cg-muted" style={{ fontSize: 12 }}>
                    {diagnostics.teamworkGraphMessage}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="cg-card">
            <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Evaluation Data Management</h3>
            <p className="cg-muted" style={{ marginTop: 0 }}>
              Remove all clearly-labeled synthetic demonstration incident records without affecting
              real Confluence-imported incidents, assessments, or audit logs.
            </p>
            <Button appearance="danger" onClick={handleClearDemo}>
              Clear Synthetic Demo Records
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
