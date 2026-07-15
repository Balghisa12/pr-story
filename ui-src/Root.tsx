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

  if (state.status === 'loading') return <Centered testid="loading">Loading changeset…</Centered>;
  if (state.status === 'error')
    return <Centered testid="load-error">Couldn’t load changeset.json — {state.message}</Centered>;

  return (
    <>
      {state.status === 'demo' && (
        <div
          data-testid="demo-banner"
          style={{
            position: 'fixed', bottom: 8, left: 8, zIndex: 10,
            background: 'var(--bg-3)', color: 'var(--fg-dim)', border: '1px solid var(--line)',
            borderRadius: 6, padding: '4px 10px', fontSize: 12, fontFamily: 'var(--sans)',
          }}
        >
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
      style={{ display: 'grid', placeItems: 'center', height: '100vh', color: 'var(--fg-dim)', fontFamily: 'var(--sans)' }}
    >
      <style>{css}</style>
      {children}
    </div>
  );
}
