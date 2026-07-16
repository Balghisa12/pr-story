import type { ReactNode } from 'react';
import type { Change, RiskSeverity, WhySource } from '../../schema/types';
import { typeColor } from '../theme';

// Concrete hex (from the palette) so the accent is assertable + consistent with typeColor.
const sourceMeta: Record<WhySource, { label: string; color: string }> = {
  pr: { label: 'from PR', color: typeColor.primary },
  commit: { label: 'from commit', color: '#43b877' },
  causal: { label: 'traced', color: typeColor.derived },
  inferred: { label: 'inferred · verify', color: typeColor.inferred },
};

const sevColor: Record<RiskSeverity, string> = {
  high: 'var(--del)',
  medium: 'var(--amber)',
  low: 'var(--fg-dim)',
};

function Section({ title, empty, children }: { title: string; empty?: string; children?: ReactNode }) {
  return (
    <div style={{ marginTop: 20 }}>
      <div className="eyebrow" style={{ marginBottom: 8 }}>{title}</div>
      {children ?? <div style={{ fontSize: 12.5, color: 'var(--fg-mute)', fontStyle: 'italic' }}>{empty}</div>}
    </div>
  );
}

export function Explanation({
  change,
  onSelectChange,
  onOpenFile,
  onOpenNode,
  nodeLabel,
  graphSlot,
}: {
  change: Change;
  onSelectChange: (id: string) => void;
  onOpenFile?: (path: string) => void;
  onOpenNode?: (id: string) => void;
  nodeLabel?: (id: string) => string;
  graphSlot?: ReactNode;
}) {
  const source = change.whySource;
  const meta = source ? sourceMeta[source] : null;
  const typeC = typeColor[change.type];

  return (
    <div key={change.id} className="rise" style={{ padding: '18px 20px' }}>
      {/* current-change card */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 4 }}>
        <span className="mono" style={{ fontSize: 11, color: 'var(--fg-mute)' }}>{change.id}</span>
        <span
          className="badge"
          style={{ color: typeC, borderColor: 'transparent', background: `${typeC}1e` }}
        >
          <span className="dot" />{change.type}
        </span>
        <span className="mono" style={{ fontSize: 10, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--fg-mute)' }}>
          {change.kind}
        </span>
      </div>
      <div className="mono" style={{ fontSize: 14, color: 'var(--fg)', fontWeight: 500, marginBottom: 18, wordBreak: 'break-word' }}>
        {change.symbol}
      </div>

      {/* the why — narrative voice */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <span className="eyebrow">Why</span>
        {meta && (
          <span
            className="badge"
            data-testid="why-source"
            data-source={source}
            style={{ color: meta.color, borderColor: `${meta.color}55` }}
          >
            <span className="dot" />{meta.label}
          </span>
        )}
      </div>
      <p className="display" style={{ margin: 0, fontSize: 16, lineHeight: 1.55, color: change.why ? 'var(--fg)' : 'var(--fg-mute)' }}>
        {change.why ?? 'No explanation yet — run the narration step to fill this in.'}
      </p>

      {change.apiImpact && (
        <div style={{ marginTop: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span className="eyebrow">API · behaviour</span>
            {change.apiImpact.breaking && (
              <span className="badge" style={{ color: 'var(--del)', borderColor: 'rgba(229,89,95,.5)', background: 'rgba(229,89,95,.12)' }}>
                <span className="dot" />breaking
              </span>
            )}
          </div>
          <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--fg-dim)', borderLeft: `2px solid ${change.apiImpact.breaking ? 'var(--del)' : 'var(--cyan)'}`, paddingLeft: 12 }}>
            {change.apiImpact.text}
          </div>
        </div>
      )}

      {change.risks && change.risks.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <div className="eyebrow" style={{ marginBottom: 8, color: 'var(--del)' }}>Behavioural risk</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {change.risks.map((r, i) => (
              <button
                key={i}
                data-testid={`risk-${r.node}`}
                onClick={() => onOpenNode?.(r.node)}
                title="Show this file's effect"
                style={{
                  textAlign: 'left', width: '100%', font: 'inherit', color: 'inherit', background: 'transparent',
                  border: 'none', cursor: onOpenNode ? 'pointer' : 'default',
                  borderLeft: `2px solid ${sevColor[r.severity]}`, paddingLeft: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                  <span className="badge" style={{ color: sevColor[r.severity], borderColor: `${sevColor[r.severity]}66` }}>
                    <span className="dot" />{r.severity} risk
                  </span>
                  <span className="mono" style={{ fontSize: 12, color: 'var(--fg)' }}>{nodeLabel ? nodeLabel(r.node) : r.node}</span>
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--fg-dim)' }}>{r.note}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {graphSlot && (
        <div style={{ marginTop: 22 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Blast radius</div>
          <div style={{ border: '1px solid var(--line)', borderRadius: 'var(--radius)', background: 'var(--panel)', padding: 6 }}>
            {graphSlot}
          </div>
        </div>
      )}

      <Section title="Reachable from" empty="Not reachable from a tracked entry point.">
        {change.entryPoints.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {change.entryPoints.map((e) => (
              <div key={e} className="mono" style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ color: 'var(--amber)' }}>◗</span>
                <span style={{ color: 'var(--fg)' }}>{e}</span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Impacts" empty="No downstream files.">
        {change.impacted.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {change.impacted.map((f) => (
              <button
                key={f}
                className="impact-file"
                data-testid={`impact-file-${f}`}
                onClick={() => onOpenFile?.(f)}
                title="See how this change affects this file"
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left',
                  background: 'transparent', border: 'none', padding: '3px 0', font: 'inherit',
                  color: 'var(--fg-dim)', cursor: onOpenFile ? 'pointer' : 'default',
                }}
              >
                <span className="mono" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f}</span>
                {onOpenFile && <span style={{ marginLeft: 'auto', color: 'var(--fg-mute)', fontSize: 12 }}>→</span>}
              </button>
            ))}
          </div>
        )}
      </Section>

      {change.suggestion && (
        <div style={{ marginTop: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span className="eyebrow">Suggestion</span>
            <span className="badge" style={{ color: 'var(--violet)', borderColor: 'rgba(169,127,242,.45)' }}>advisory</span>
          </div>
          <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--fg-dim)', borderLeft: '2px solid var(--violet)', paddingLeft: 12 }}>
            {change.suggestion}
          </div>
        </div>
      )}

      {change.relates.length > 0 && (
        <Section title="Related changes">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {change.relates.map((id) => (
              <button key={id} className="pill" data-testid={`relate-${id}`} onClick={() => onSelectChange(id)}>
                {id}
              </button>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
