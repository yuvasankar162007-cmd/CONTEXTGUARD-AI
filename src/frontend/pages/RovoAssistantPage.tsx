import { useState } from 'react';
import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import { previewRovoAction } from '../services/bridge.ts';

const ROVO_ACTIONS_CATALOG = [
  {
    key: 'find-historical-incidents',
    verb: 'GET',
    title: 'Find Historical Incidents',
    description: 'Search approved historical incidents by keywords, component, or category.'
  },
  {
    key: 'assess-jira-issue',
    verb: 'GET',
    title: 'Assess Jira Issue',
    description: 'Analyze a Jira issue against approved incidents and produce an evidence-based assessment.'
  },
  {
    key: 'retrieve-assessment-evidence',
    verb: 'GET',
    title: 'Retrieve Assessment Evidence',
    description: 'Retrieve the latest recorded assessment, matched signals, and evidence for an issue.'
  },
  {
    key: 'generate-safeguard-checklist',
    verb: 'GET',
    title: 'Generate Safeguard Checklist',
    description: 'Return preventive checklist items grounded in matched incidents (read-only).'
  },
  {
    key: 'create-safeguard-subtasks',
    verb: 'CREATE',
    title: 'Create Safeguard Subtasks',
    description: 'Write action requiring explicit confirmCreate=true before creating Jira subtasks.'
  }
];

export function RovoAssistantPage() {
  const [selectedAction, setSelectedAction] = useState('find-historical-incidents');
  const [issueKey, setIssueKey] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);

  const handleRunPreview = async () => {
    setLoading(true);
    setError(null);
    try {
      const params =
        selectedAction === 'find-historical-incidents'
          ? { query: query.trim() || undefined }
          : { issueKey: issueKey.trim() || undefined };
      const data = await previewRovoAction(selectedAction, params);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview execution failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="cg-stack">
      <div className="cg-section-header">
        <div>
          <h2 className="cg-section-title">ContextGuard Rovo AI &amp; MCP Integration</h2>
          <p className="cg-subtitle">
            Configured with <span className="cg-mono">rovo:agent</span>,{' '}
            <span className="cg-mono">rovo:skill</span>, five guarded{' '}
            <span className="cg-mono">action</span> modules, and{' '}
            <span className="cg-mono">rovo:mcp</span> tool definitions.
          </p>
        </div>
      </div>

      <SectionMessage appearance="information" title="How to chat with ContextGuard AI in Rovo">
        <p>
          Open <strong>Atlassian Rovo Chat</strong> inside Jira or Confluence and select the{' '}
          <strong>ContextGuard AI</strong> agent. The agent invokes the authorized Forge actions
          below, strictly uses returned records, and never creates Jira subtasks without your
          explicit confirmation.
        </p>
      </SectionMessage>

      <div className="cg-grid-2">
        <div className="cg-card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Registered Forge Rovo Actions &amp; MCP Tools</h3>
          <div className="cg-stack-sm">
            {ROVO_ACTIONS_CATALOG.map((item) => (
              <div key={item.key} className="cg-card-compact">
                <div className="cg-between" style={{ marginBottom: 4 }}>
                  <strong>{item.title}</strong>
                  <Lozenge appearance={item.verb === 'GET' ? 'inprogress' : 'moved'}>
                    {item.verb === 'GET' ? 'READ-ONLY (GET)' : 'WRITE (CREATE)'}
                  </Lozenge>
                </div>
                <div className="cg-mono cg-muted" style={{ marginBottom: 4 }}>
                  {item.key}
                </div>
                <div style={{ fontSize: 13 }}>{item.description}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="cg-card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>
            Action Grounding Inspector (Read-Only Preview)
          </h3>
          <p className="cg-muted" style={{ marginTop: 0 }}>
            Inspect the exact grounded JSON payload that ContextGuard&apos;s Forge functions return
            to the Rovo Agent. Write actions (<span className="cg-mono">create-safeguard-subtasks</span>)
            are excluded from preview and require explicit user confirmation.
          </p>

          <div className="cg-field">
            <label className="cg-label">Select Read-Only Rovo Action</label>
            <select
              className="cg-select"
              value={selectedAction}
              onChange={(e) => setSelectedAction(e.target.value)}
            >
              {ROVO_ACTIONS_CATALOG.filter((a) => a.verb === 'GET').map((a) => (
                <option key={a.key} value={a.key}>
                  {a.title} ({a.key})
                </option>
              ))}
            </select>
          </div>

          {selectedAction === 'find-historical-incidents' ? (
            <div className="cg-field">
              <label className="cg-label">Search Query (Optional)</label>
              <input
                className="cg-input"
                placeholder="e.g., idempotency, payment, migration..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          ) : (
            <div className="cg-field">
              <label className="cg-label">Jira Issue Key</label>
              <input
                className="cg-input"
                placeholder="e.g., PAY-142"
                value={issueKey}
                onChange={(e) => setIssueKey(e.target.value.toUpperCase())}
              />
            </div>
          )}

          <div className="cg-row" style={{ marginBottom: 12 }}>
            <Button
              appearance="primary"
              onClick={handleRunPreview}
              isLoading={loading}
              isDisabled={loading}
            >
              Execute Grounded Action
            </Button>
          </div>

          {error && (
            <SectionMessage appearance="error" title="Execution Error">
              <p>{error}</p>
            </SectionMessage>
          )}

          {result !== null && (
            <div>
              <div className="cg-label">Action Output Returned to Rovo</div>
              <pre className="cg-pre">{JSON.stringify(result, null, 2)}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
