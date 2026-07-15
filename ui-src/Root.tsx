import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Changeset } from '../schema/types';
import { App } from './App';
import { sampleChangeset } from './sample/changeset.sample';
import { css } from './theme';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; changeset: Changeset }
  | { status: 'demo'; changeset: Changeset }
  | { status: 'error'; message: string };

export function Root() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    fetch('changeset.json')
      .then((r) => {
        if (r.status === 404) return null; // no live data → demo fallback
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => {
        if (cancelled) return;
        setState(data === null ? { status: 'demo', changeset: sampleChangeset } : { status: 'ready', changeset: data });
      })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', message: String(err?.message ?? err) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === 'loading') {
    return (
      <Centered testid="loading">
        <div className="display" style={{ fontSize: 19, color: 'var(--fg)' }}>Reading the changeset…</div>
      </Centered>
    );
  }
  if (state.status === 'error') {
    return (
      <Centered testid="load-error">
        <div className="display" style={{ fontSize: 20, color: 'var(--fg)' }}>Couldn’t load the changeset</div>
        <div className="mono" style={{ fontSize: 12.5, color: 'var(--fg-mute)' }}>{state.message}</div>
      </Centered>
    );
  }

  return (
    <>
      {state.status === 'demo' && (
        <div
          data-testid="demo-banner"
          style={{
            position: 'fixed', bottom: 12, left: 12, zIndex: 30,
            display: 'flex', alignItems: 'center', gap: 8,
            background: 'var(--raised)', color: 'var(--fg-dim)', border: '1px solid var(--line-strong)',
            borderRadius: 999, padding: '5px 13px', fontSize: 12, fontFamily: 'var(--sans)',
            boxShadow: '0 8px 30px -12px rgba(0,0,0,.7)',
          }}
        >
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--amber)' }} />
          Sample data — run the analyzer on a real PR to replace it.
        </div>
      )}
      <App changeset={state.changeset} />
    </>
  );
}

function Centered({ testid, children }: { testid: string; children: ReactNode }) {
  return (
    <div
      data-testid={testid}
      style={{
        display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center', justifyContent: 'center',
        height: '100vh', color: 'var(--fg-dim)', fontFamily: 'var(--sans)', fontSize: 14, textAlign: 'center',
      }}
    >
      <style>{css}</style>
      {children}
    </div>
  );
}
