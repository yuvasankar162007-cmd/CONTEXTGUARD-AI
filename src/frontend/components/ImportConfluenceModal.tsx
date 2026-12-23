import { useState } from 'react';
import Button from '@atlaskit/button/new';
import Modal, {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle
} from '@atlaskit/modal-dialog';
import SectionMessage from '@atlaskit/section-message';
import { importConfluenceIncident } from '../services/bridge.ts';
import type { IncidentRecord } from '../types/index.js';

interface ImportConfluenceModalProps {
  onClose: () => void;
  onImported: (incident: IncidentRecord) => void;
}

export function ImportConfluenceModal({ onClose, onImported }: ImportConfluenceModalProps) {
  const [reference, setReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleImport = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await importConfluenceIncident(reference);
      onImported(result.incident);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import Confluence page.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal onClose={onClose} width="medium">
      <ModalHeader>
        <ModalTitle>Import Historical Incident from Confluence</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <div className="cg-stack">
          <SectionMessage appearance="information">
            <p>
              Enter a Confluence Cloud page URL or numeric page ID. ContextGuard fetches the page
              using your Confluence permissions, extracts structured headings without inventing missing
              root causes or prevention measures, and saves it as <strong>Pending Review</strong> so
              you can verify before approving.
            </p>
          </SectionMessage>

          {error && (
            <SectionMessage appearance="error" title="Import failed">
              <p>{error}</p>
            </SectionMessage>
          )}

          <div className="cg-field">
            <label className="cg-label" htmlFor="confluence-ref-input">
              Confluence Page URL or Page ID
            </label>
            <input
              id="confluence-ref-input"
              className="cg-input"
              type="text"
              placeholder="e.g., https://your-site.atlassian.net/wiki/spaces/ENG/pages/123456789/Postmortem or 123456789"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              disabled={loading}
            />
          </div>
        </div>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose} isDisabled={loading}>
          Cancel
        </Button>
        <Button
          appearance="primary"
          onClick={handleImport}
          isDisabled={loading || !reference.trim()}
          isLoading={loading}
        >
          Fetch &amp; Extract Incident
        </Button>
      </ModalFooter>
    </Modal>
  );
}
