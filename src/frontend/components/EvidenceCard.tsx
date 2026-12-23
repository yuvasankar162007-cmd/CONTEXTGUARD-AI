import Lozenge from '@atlaskit/lozenge';
import type { IncidentMatch } from '../types/index.js';
import { MatchStrengthLozenge, SeverityLozenge } from './StatusLozenge.tsx';

interface EvidenceCardProps {
  match: IncidentMatch;
  compact?: boolean;
}

export function EvidenceCard({ match, compact = false }: EvidenceCardProps) {
  const activeSignals = match.signals.filter((s) => s.matchedTerms.length > 0);

  return (
    <div className={compact ? 'cg-card-compact' : 'cg-card'}>
      <div className="cg-between">
        <div>
          <div className="cg-row" style={{ marginBottom: 6 }}>
            <MatchStrengthLozenge strength={match.matchStrength} />
            <SeverityLozenge severity={match.severity} />
            {match.isSynthetic && (
              <Lozenge appearance="new" isBold>
                SYNTHETIC DEMO
              </Lozenge>
            )}
            <span className="cg-muted">
              Deterministic similarity index: <strong>{match.deterministicScore}/100</strong>
            </span>
          </div>
          <h4 style={{ margin: '0 0 4px', fontSize: compact ? 14 : 16 }}>
            {match.incidentTitle}
          </h4>
          <div className="cg-muted">
            Component: <strong>{match.affectedComponent}</strong> • Service:{' '}
            <strong>{match.affectedService}</strong> • Category: {match.category}
          </div>
        </div>
        <a
          href={match.originalUrl}
          target="_blank"
          rel="noreferrer"
          style={{ fontSize: 13, fontWeight: 500, color: '#0c66e4', textDecoration: 'none' }}
        >
          Source Page ({match.sourcePageId}) ↗
        </a>
      </div>

      <hr className="cg-divider" />

      <div className="cg-stack-sm">
        <div>
          <div className="cg-label">Why It Matched</div>
          <div style={{ fontSize: 13, lineHeight: 1.45 }}>{match.reasonSummary}</div>
        </div>

        <div>
          <div className="cg-label">Matched Signals Breakdown</div>
          <div className="cg-stack-sm">
            {activeSignals.map((sig) => (
              <div key={sig.dimension}>
                <div className="cg-between" style={{ fontSize: 12, marginBottom: 3 }}>
                  <span>
                    <strong>{sig.label}</strong> (weight {sig.weight}%) —{' '}
                    <span className="cg-muted">{sig.matchedTerms.join(', ')}</span>
                  </span>
                  <span className="cg-mono">+{sig.contribution} pts</span>
                </div>
                <div className="cg-signal-bar-track">
                  <div
                    className="cg-signal-bar-fill"
                    style={{ width: `${Math.min(100, Math.round((sig.contribution / Math.max(sig.weight, 1)) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {match.historicalPreventionMeasures.length > 0 ? (
          <div>
            <div className="cg-label">Documented Historical Prevention Measures</div>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13 }}>
              {match.historicalPreventionMeasures.map((pm, idx) => (
                <li key={idx} style={{ marginBottom: 3 }}>
                  {pm}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="cg-muted">
            No documented prevention measures were recorded on this source incident.
          </div>
        )}
      </div>
    </div>
  );
}
