import { useState } from 'react';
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
import {
  approveIncident,
  archiveIncident,
  deleteIncident,
  updateIncident
} from '../services/bridge.ts';
import type { IncidentRecord, IncidentSeverity } from '../types/index.js';
import { IncidentStatusLozenge, SeverityLozenge } from './StatusLozenge.tsx';

interface IncidentDetailModalProps {
  incident: IncidentRecord;
  onClose: () => void;
  onSaved: () => void;
}

export function IncidentDetailModal({ incident, onClose, onSaved }: IncidentDetailModalProps) {
  const [title, setTitle] = useState(incident.title);
  const [affectedService, setAffectedService] = useState(incident.affectedService);
  const [affectedComponent, setAffectedComponent] = useState(incident.affectedComponent);
  const [category, setCategory] = useState(incident.category);
  const [severity, setSeverity] = useState<IncidentSeverity>(incident.severity);
  const [failureTrigger, setFailureTrigger] = useState(incident.failureTrigger);
  const [rootCause, setRootCause] = useState(incident.rootCause);
  const [impact, setImpact] = useState(incident.impact);
  const [detectionMethod, setDetectionMethod] = useState(incident.detectionMethod);
  const [resolution, setResolution] = useState(incident.resolution);
  const [preventionText, setPreventionText] = useState(incident.preventionMeasures.join('\n'));
  const [keywordsText, setKeywordsText] = useState(incident.technicalKeywords.join(', '));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buildPatch = () => ({
    title,
    affectedService,
    affectedComponent,
    category,
    severity,
    failureTrigger,
    rootCause,
    impact,
    detectionMethod,
    resolution,
    preventionMeasures: preventionText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean),
    technicalKeywords: keywordsText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  });

  const handleSave = async (alsoApprove = false) => {
    setBusy(true);
    setError(null);
    try {
      await updateIncident(incident.id, buildPatch());
      if (alsoApprove) {
        await approveIncident(incident.id);
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save incident.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async () => {
    setBusy(true);
    setError(null);
    try {
      await archiveIncident(incident.id);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to archive incident.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteIncident(incident.id);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete incident.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} width="large">
      <ModalHeader>
        <ModalTitle>Review &amp; Edit Incident Record</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <div className="cg-stack">
          <div className="cg-between">
            <div className="cg-row">
              <IncidentStatusLozenge status={incident.status} />
              <SeverityLozenge severity={incident.severity} />
              {incident.isSynthetic && (
                <Lozenge appearance="new" isBold>
                  SYNTHETIC DEMO
                </Lozenge>
              )}
            </div>
            <a
              href={incident.originalUrl}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: 13, color: '#0c66e4' }}
            >
              Source Page ({incident.sourcePageId}) ↗
            </a>
          </div>

          {incident.extractionMetadata.parserNotes.length > 0 && (
            <SectionMessage appearance="warning" title="Extraction &amp; Verification Notes">
              <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                {incident.extractionMetadata.parserNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </SectionMessage>
          )}

          {error && (
            <SectionMessage appearance="error" title="Error">
              <p>{error}</p>
            </SectionMessage>
          )}

          <div className="cg-field">
            <label className="cg-label">Incident Title</label>
            <input
              className="cg-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="cg-grid-2">
            <div className="cg-field">
              <label className="cg-label">Affected Service</label>
              <input
                className="cg-input"
                value={affectedService}
                onChange={(e) => setAffectedService(e.target.value)}
              />
            </div>
            <div className="cg-field">
              <label className="cg-label">Affected Component</label>
              <input
                className="cg-input"
                value={affectedComponent}
                onChange={(e) => setAffectedComponent(e.target.value)}
              />
            </div>
            <div className="cg-field">
              <label className="cg-label">Incident Category</label>
              <select
                className="cg-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {INCIDENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div className="cg-field">
              <label className="cg-label">Severity</label>
              <select
                className="cg-select"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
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
              value={failureTrigger}
              onChange={(e) => setFailureTrigger(e.target.value)}
            />
          </div>

          <div className="cg-field">
            <label className="cg-label">Root Cause (Extracted Only — Never Fabricated)</label>
            <textarea
              className="cg-textarea"
              rows={3}
              value={rootCause}
              onChange={(e) => setRootCause(e.target.value)}
            />
          </div>

          <div className="cg-grid-2">
            <div className="cg-field">
              <label className="cg-label">Impact</label>
              <textarea
                className="cg-textarea"
                rows={2}
                value={impact}
                onChange={(e) => setImpact(e.target.value)}
              />
            </div>
            <div className="cg-field">
              <label className="cg-label">Detection Method</label>
              <textarea
                className="cg-textarea"
                rows={2}
                value={detectionMethod}
                onChange={(e) => setDetectionMethod(e.target.value)}
              />
            </div>
          </div>

          <div className="cg-field">
            <label className="cg-label">Resolution</label>
            <textarea
              className="cg-textarea"
              rows={2}
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
            />
          </div>

          <div className="cg-field">
            <label className="cg-label">Prevention Measures (One Per Line)</label>
            <textarea
              className="cg-textarea"
              rows={3}
              value={preventionText}
              onChange={(e) => setPreventionText(e.target.value)}
            />
          </div>

          <div className="cg-field">
            <label className="cg-label">Technical Keywords (Comma-Separated)</label>
            <input
              className="cg-input"
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
            />
          </div>

          {confirmDelete && (
            <SectionMessage appearance="error" title="Confirm Permanent Deletion">
              <p>
                Deleting this record permanently removes it from Forge Storage. Are you sure?
              </p>
              <div className="cg-row" style={{ marginTop: 8 }}>
                <Button appearance="danger" onClick={handleDelete} isDisabled={busy}>
                  Yes, Permanently Delete
                </Button>
                <Button appearance="subtle" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
              </div>
            </SectionMessage>
          )}
        </div>
      </ModalBody>
      <ModalFooter>
        <div className="cg-between" style={{ width: '100%' }}>
          <div className="cg-row">
            {!confirmDelete && (
              <Button
                appearance="danger"
                onClick={() => setConfirmDelete(true)}
                isDisabled={busy}
              >
                Delete
              </Button>
            )}
            {incident.status !== 'archived' && (
              <Button appearance="subtle" onClick={handleArchive} isDisabled={busy}>
                Archive
              </Button>
            )}
          </div>
          <div className="cg-row">
            <Button appearance="subtle" onClick={onClose} isDisabled={busy}>
              Close
            </Button>
            <Button appearance="default" onClick={() => handleSave(false)} isDisabled={busy}>
              Save Draft
            </Button>
            <Button
              appearance="primary"
              onClick={() => handleSave(true)}
              isLoading={busy}
              isDisabled={busy}
            >
              {incident.status === 'approved' ? 'Save Changes' : 'Save & Approve for Matching'}
            </Button>
          </div>
        </div>
      </ModalFooter>
    </Modal>
  );
}
