import { useCallback, useEffect, useMemo, useState } from 'react';
import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import Modal, {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle
} from '@atlaskit/modal-dialog';
import SectionMessage from '@atlaskit/section-message';
import { INCIDENT_CATEGORIES } from '../../shared/constants/index.js';
import { ImportConfluenceModal } from '../components/ImportConfluenceModal.tsx';
import { IncidentDetailModal } from '../components/IncidentDetailModal.tsx';
import { IncidentStatusLozenge, SeverityLozenge } from '../components/StatusLozenge.tsx';
import {
  clearSyntheticDemoIncidents,
  createManualIncident,
  listIncidents,
  loadSyntheticDemoIncidents
} from '../services/bridge.ts';
import type { IncidentRecord, IncidentSeverity, IncidentStatus } from '../types/index.js';

export function IncidentLibraryPage() {
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [componentFilter, setComponentFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | 'all'>('all');

  const [showImportModal, setShowImportModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);

  // Manual creation state
  const [manualTitle, setManualTitle] = useState('');
  const [manualService, setManualService] = useState('');
  const [manualComponent, setManualComponent] = useState('');
  const [manualCategory, setManualCategory] = useState<string>(INCIDENT_CATEGORIES[0]);
  const [manualSeverity, setManualSeverity] = useState<IncidentSeverity>('high');
  const [manualTrigger, setManualTrigger] = useState('');
  const [manualRootCause, setManualRootCause] = useState('');
  const [manualPrevention, setManualPrevention] = useState('');
  const [manualKeywords, setManualKeywords] = useState('');
  const [manualBusy, setManualBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listIncidents({
        query: query || undefined,
        component: componentFilter !== 'all' ? componentFilter : undefined,
        category: categoryFilter !== 'all' ? categoryFilter : undefined,
        status: statusFilter
      });
      setIncidents(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Incident Library.');
    } finally {
      setLoading(false);
    }
  }, [query, componentFilter, categoryFilter, statusFilter]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const availableComponents = useMemo(() => {
    const set = new Set<string>();
    incidents.forEach((i) => {
      if (i.affectedComponent && i.affectedComponent !== 'Unspecified') {
        set.add(i.affectedComponent);
      }
    });
    return Array.from(set).sort();
  }, [incidents]);

  const handleLoadSynthetic = async () => {
    setNotice(null);
    setError(null);
    try {
      const res = await loadSyntheticDemoIncidents();
      setNotice(
        res.loadedCount > 0
          ? `Loaded ${res.loadedCount} clearly-labeled SYNTHETIC DEMO incident record(s) for evaluation.`
          : 'Synthetic demo records are already loaded.'
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load demo data.');
    }
  };

  const handleClearSynthetic = async () => {
    setNotice(null);
    setError(null);
    try {
      const res = await clearSyntheticDemoIncidents();
      setNotice(`Removed ${res.removedCount} synthetic demo record(s).`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove demo data.');
    }
  };

  const handleCreateManual = async () => {
    setManualBusy(true);
    setError(null);
    try {
      const created = await createManualIncident({
        title: manualTitle,
        affectedService: manualService,
        affectedComponent: manualComponent,
        category: manualCategory,
        severity: manualSeverity,
        failureTrigger: manualTrigger,
        rootCause: manualRootCause,
        preventionMeasures: manualPrevention
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        technicalKeywords: manualKeywords
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
        approveImmediately: true
      });
      setShowManualModal(false);
      setManualTitle('');
      setManualService('');
      setManualComponent('');
      setManualTrigger('');
      setManualRootCause('');
      setManualPrevention('');
      setManualKeywords('');
      setNotice(`Created and approved incident "${created.title}".`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create incident.');
    } finally {
      setManualBusy(false);
    }
  };

  const hasSynthetic = incidents.some((i) => i.isSynthetic);

  return (
    <div className="cg-stack">
      <div className="cg-section-header">
        <div>
          <h2 className="cg-section-title">Historical Incident Library</h2>
          <p className="cg-subtitle">
            Import Confluence postmortems, review extracted structure, and approve records for
            Context Matching.
          </p>
        </div>
        <div className="cg-row">
          {!hasSynthetic ? (
            <Button appearance="subtle" onClick={handleLoadSynthetic}>
              Load Synthetic Demo Incidents
            </Button>
          ) : (
            <Button appearance="subtle" onClick={handleClearSynthetic}>
              Clear Synthetic Demo Data
            </Button>
          )}
          <Button appearance="default" onClick={() => setShowManualModal(true)}>
            Add Record Manually
          </Button>
          <Button appearance="primary" onClick={() => setShowImportModal(true)}>
            Import from Confluence
          </Button>
        </div>
      </div>

      {notice && (
        <SectionMessage appearance="success">
          <p>{notice}</p>
        </SectionMessage>
      )}

      {error && (
        <SectionMessage appearance="error" title="Incident Library Error">
          <p>{error}</p>
        </SectionMessage>
      )}

      <div className="cg-card">
        <div className="cg-toolbar" style={{ marginBottom: 0 }}>
          <div style={{ flex: '2 1 240px' }}>
            <input
              className="cg-input"
              placeholder="Search title, component, keywords, root cause..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <select
              className="cg-select"
              value={componentFilter}
              onChange={(e) => setComponentFilter(e.target.value)}
            >
              <option value="all">All Components</option>
              {availableComponents.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <select
              className="cg-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All Categories</option>
              {INCIDENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 150px' }}>
            <select
              className="cg-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as IncidentStatus | 'all')}
            >
              <option value="all">All Statuses</option>
              <option value="approved">Approved</option>
              <option value="draft">Pending Review</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="cg-card cg-muted">Loading historical incidents...</div>
      ) : incidents.length === 0 ? (
        <div className="cg-card">
          <SectionMessage appearance="information" title="No incidents match your view">
            <p>
              Import an incident postmortem page from Confluence, create one manually, or load the
              clearly-labeled synthetic demo dataset to explore Context Matching.
            </p>
          </SectionMessage>
        </div>
      ) : (
        <div className="cg-stack">
          {incidents.map((inc) => (
            <div key={inc.id} className="cg-card">
              <div className="cg-between">
                <div style={{ flex: 1 }}>
                  <div className="cg-row" style={{ marginBottom: 6 }}>
                    <IncidentStatusLozenge status={inc.status} />
                    <SeverityLozenge severity={inc.severity} />
                    <Lozenge appearance="default">{inc.affectedComponent}</Lozenge>
                    <Lozenge appearance="inprogress">{inc.category}</Lozenge>
                    {inc.isSynthetic && (
                      <Lozenge appearance="new" isBold>
                        SYNTHETIC DEMO
                      </Lozenge>
                    )}
                  </div>
                  <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>{inc.title}</h3>
                  <div className="cg-muted" style={{ marginBottom: 8 }}>
                    Service: <strong>{inc.affectedService}</strong> • Source:{' '}
                    <a
                      href={inc.originalUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: '#0c66e4' }}
                    >
                      {inc.sourcePageId} ↗
                    </a>
                  </div>
                  {inc.rootCause && (
                    <div style={{ fontSize: 13, marginBottom: 6 }}>
                      <strong>Root Cause:</strong> {inc.rootCause}
                    </div>
                  )}
                  {inc.failureTrigger && (
                    <div style={{ fontSize: 13, marginBottom: 6 }}>
                      <strong>Failure Trigger:</strong> {inc.failureTrigger}
                    </div>
                  )}
                  {inc.preventionMeasures.length > 0 && (
                    <div style={{ fontSize: 13 }}>
                      <strong>Prevention Measures:</strong> {inc.preventionMeasures.length} recorded
                    </div>
                  )}
                </div>
                <div className="cg-row">
                  <Button appearance="default" onClick={() => setSelectedIncident(inc)}>
                    View / Edit
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showImportModal && (
        <ImportConfluenceModal
          onClose={() => setShowImportModal(false)}
          onImported={async (inc) => {
            setShowImportModal(false);
            setNotice(
              `Imported "${inc.title}" from Confluence (${inc.sourcePageId}). Review extracted fields and approve when ready.`
            );
            setSelectedIncident(inc);
            await refresh();
          }}
        />
      )}

      {selectedIncident && (
        <IncidentDetailModal
          incident={selectedIncident}
          onClose={() => setSelectedIncident(null)}
          onSaved={async () => {
            setSelectedIncident(null);
            await refresh();
          }}
        />
      )}

      {showManualModal && (
        <Modal onClose={() => setShowManualModal(false)} width="large">
          <ModalHeader>
            <ModalTitle>Add Structured Incident Record</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <div className="cg-stack">
              <div className="cg-field">
                <label className="cg-label">Incident Title *</label>
                <input
                  className="cg-input"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="e.g., Webhook retry storm exhausted worker queue"
                />
              </div>
              <div className="cg-grid-2">
                <div className="cg-field">
                  <label className="cg-label">Affected Service</label>
                  <input
                    className="cg-input"
                    value={manualService}
                    onChange={(e) => setManualService(e.target.value)}
                  />
                </div>
                <div className="cg-field">
                  <label className="cg-label">Affected Component</label>
                  <input
                    className="cg-input"
                    value={manualComponent}
                    onChange={(e) => setManualComponent(e.target.value)}
                  />
                </div>
                <div className="cg-field">
                  <label className="cg-label">Category</label>
                  <select
                    className="cg-select"
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value)}
                  >
                    {INCIDENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="cg-field">
                  <label className="cg-label">Severity</label>
                  <select
                    className="cg-select"
                    value={manualSeverity}
                    onChange={(e) => setManualSeverity(e.target.value as IncidentSeverity)}
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>
              </div>
              <div className="cg-field">
                <label className="cg-label">Failure Trigger</label>
                <textarea
                  className="cg-textarea"
                  rows={2}
                  value={manualTrigger}
                  onChange={(e) => setManualTrigger(e.target.value)}
                />
              </div>
              <div className="cg-field">
                <label className="cg-label">Root Cause</label>
                <textarea
                  className="cg-textarea"
                  rows={2}
                  value={manualRootCause}
                  onChange={(e) => setManualRootCause(e.target.value)}
                />
              </div>
              <div className="cg-field">
                <label className="cg-label">Prevention Measures (One Per Line)</label>
                <textarea
                  className="cg-textarea"
                  rows={3}
                  value={manualPrevention}
                  onChange={(e) => setManualPrevention(e.target.value)}
                />
              </div>
              <div className="cg-field">
                <label className="cg-label">Technical Keywords (Comma-Separated)</label>
                <input
                  className="cg-input"
                  value={manualKeywords}
                  onChange={(e) => setManualKeywords(e.target.value)}
                  placeholder="retry, idempotency, payment, timeout"
                />
              </div>
            </div>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={() => setShowManualModal(false)}>
              Cancel
            </Button>
            <Button
              appearance="primary"
              onClick={handleCreateManual}
              isLoading={manualBusy}
              isDisabled={manualBusy || !manualTitle.trim()}
            >
              Save &amp; Approve
            </Button>
          </ModalFooter>
        </Modal>
      )}
    </div>
  );
}
