import { useState } from 'react';
import Button from '@atlaskit/button/new';
import Modal, {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle
} from '@atlaskit/modal-dialog';
import SectionMessage from '@atlaskit/section-message';
import { applySafeguardChecklist } from '../services/bridge.ts';
import type { AssessmentRecord, AuditRecord, SafeguardItem } from '../types/index.js';

interface SafeguardChecklistModalProps {
  assessment: AssessmentRecord;
  onClose: () => void;
  onCompleted: (audit: AuditRecord) => void;
}

export function SafeguardChecklistModal({
  assessment,
  onClose,
  onCompleted
}: SafeguardChecklistModalProps) {
  const [items, setItems] = useState<SafeguardItem[]>(
    assessment.suggestedSafeguards.map((item) => ({ ...item }))
  );
  const [customTitle, setCustomTitle] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCount = items.filter((i) => i.selected && i.title.trim()).length;

  const toggleItem = (id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item))
    );
  };

  const updateTitle = (id: string, title: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, title } : item))
    );
  };

  const addCustomItem = () => {
    const trimmed = customTitle.trim();
    if (!trimmed) return;
    setItems((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        title: trimmed,
        description: 'Custom safeguard added by developer during review.',
        sourceIncidentId: assessment.matches[0]?.incidentId ?? 'manual',
        sourceIncidentTitle: assessment.matches[0]?.incidentTitle ?? 'Manual Review',
        origin: 'recommended-verification',
        selected: true
      }
    ]);
    setCustomTitle('');
  };

  const handleCreateSubtasks = async () => {
    setBusy(true);
    setError(null);
    try {
      const selected = items
        .filter((i) => i.selected && i.title.trim())
        .map((i) => ({
          title: i.title.trim(),
          description: i.description,
          sourceIncidentTitle: i.sourceIncidentTitle
        }));

      const audit = await applySafeguardChecklist({
        issueKey: assessment.issueKey,
        assessmentId: assessment.id,
        safeguards: selected,
        confirmCreate: confirmed
      });
      onCompleted(audit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create Jira subtasks.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} width="large">
      <ModalHeader>
        <ModalTitle>Apply Safeguard Checklist — {assessment.issueKey}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <div className="cg-stack">
          <SectionMessage appearance="information">
            <p>
              Review and edit the preventive safeguards below. Selected items will be created as
              Jira subtasks linked to <strong>{assessment.issueKey}</strong> using your Jira
              permissions. Nothing is modified until you confirm.
            </p>
          </SectionMessage>

          {error && (
            <SectionMessage appearance="error" title="Subtask Creation Error">
              <p>{error}</p>
            </SectionMessage>
          )}

          <div className="cg-stack-sm">
            {items.map((item) => (
              <div key={item.id} className="cg-card-compact">
                <div className="cg-row" style={{ alignItems: 'flex-start' }}>
                  <input
                    type="checkbox"
                    checked={item.selected}
                    onChange={() => toggleItem(item.id)}
                    style={{ marginTop: 6 }}
                  />
                  <div style={{ flex: 1 }}>
                    <input
                      className="cg-input"
                      value={item.title}
                      onChange={(e) => updateTitle(item.id, e.target.value)}
                    />
                    <div className="cg-muted" style={{ marginTop: 4, fontSize: 12 }}>
                      {item.description}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="cg-row">
            <input
              className="cg-input"
              style={{ flex: 1 }}
              placeholder="Add custom safeguard task..."
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
            />
            <Button appearance="default" onClick={addCustomItem} isDisabled={!customTitle.trim()}>
              Add Item
            </Button>
          </div>

          <label
            className="cg-card-compact"
            style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}
          >
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span style={{ fontSize: 13 }}>
              I confirm creating <strong>{selectedCount}</strong> Jira subtask(s) under{' '}
              <strong>{assessment.issueKey}</strong> and recording this decision in the audit trail.
            </span>
          </label>
        </div>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose} isDisabled={busy}>
          Cancel
        </Button>
        <Button
          appearance="primary"
          onClick={handleCreateSubtasks}
          isDisabled={busy || !confirmed || selectedCount === 0}
          isLoading={busy}
        >
          Create {selectedCount} Jira Subtask(s)
        </Button>
      </ModalFooter>
    </Modal>
  );
}
