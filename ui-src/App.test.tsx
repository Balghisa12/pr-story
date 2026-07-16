import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import type { Change, Changeset } from '../schema/types';
import { App, orderedChanges } from './App';
import { sampleChangeset } from './sample/changeset.sample';

// Minimal valid Change; override only the fields a test cares about.
function mkChange(id: string, parent: string | null): Change {
  return {
    id, symbol: id, file: `${id}.ts`, kind: 'new', type: parent ? 'derived' : 'primary',
    parent, whySource: null, why: null, diff: [], callSites: [], impacted: [],
    entryPoints: [], relates: [], focus: id, nodes: [], edges: [],
  };
}

describe('orderedChanges', () => {
  it('places each derived change immediately after its parent', () => {
    const ids = orderedChanges(sampleChangeset).map((c) => c.id);
    expect(ids.indexOf('C3')).toBeGreaterThan(ids.indexOf('C1'));
    expect(ids.indexOf('C4')).toBeGreaterThan(ids.indexOf('C1'));
  });
  it('lists primary changes before unrelated inferred changes', () => {
    const ids = orderedChanges(sampleChangeset).map((c) => c.id);
    expect(ids.indexOf('C1')).toBeLessThan(ids.indexOf('C5'));
  });
  it('preserves the sample order [C1,C3,C4,C2,C5]', () => {
    expect(orderedChanges(sampleChangeset).map((c) => c.id)).toEqual(['C1', 'C3', 'C4', 'C2', 'C5']);
  });
  it('recurses into multi-level derived chains (grandchildren appear)', () => {
    const chained: Changeset = {
      ...sampleChangeset,
      graph: { nodes: [], edges: [] },
      files: {},
      changes: [
        mkChange('C1', null),
        mkChange('C2', 'C1'),
        mkChange('C3', 'C2'), // grandchild of C1
        mkChange('C4', null), // unrelated root
      ],
    };
    const ids = orderedChanges(chained).map((c) => c.id);
    expect(ids).toEqual(['C1', 'C2', 'C3', 'C4']);
    expect(ids).toContain('C3');
  });
});

describe('App shell', () => {
  it('renders the four regions and starts on the first change', () => {
    render(<App changeset={sampleChangeset} />);
    expect(screen.getByTestId('spine')).toBeInTheDocument();
    expect(screen.getByTestId('code')).toBeInTheDocument();
    expect(screen.getByTestId('explanation')).toBeInTheDocument();
    expect(screen.getByTestId('app-root')).toHaveAttribute('data-current-change', 'C1');
  });

  it('renders a PR overview with the summary and collapses it', async () => {
    render(<App changeset={sampleChangeset} />);
    const user = userEvent.setup();
    expect(screen.getByTestId('overview')).toHaveTextContent(/makes checkout charges idempotent/i);
    await user.click(screen.getByTestId('overview-toggle'));
    expect(screen.getByTestId('overview')).not.toHaveTextContent(/makes checkout charges idempotent/i);
  });

  it('renders a PR header with the number and title', () => {
    render(<App changeset={sampleChangeset} />);
    const header = screen.getByTestId('pr-header');
    expect(header).toHaveTextContent(sampleChangeset.pr.title);
    expect(header).toHaveTextContent(`#${sampleChangeset.pr.number}`);
  });

  it('renders an empty state for a changeset with no changes', () => {
    const emptyChangeset: Changeset = {
      ...sampleChangeset,
      graph: { nodes: [], edges: [] },
      files: {},
      changes: [],
    };
    expect(() => render(<App changeset={emptyChangeset} />)).not.toThrow();
    expect(screen.getByTestId('app-empty')).toBeInTheDocument();
  });

  it('advances to the next change on ArrowRight and j', async () => {
    render(<App changeset={sampleChangeset} />);
    const user = userEvent.setup();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('app-root')).toHaveAttribute('data-current-change', 'C3');
    await user.keyboard('j');
    expect(screen.getByTestId('app-root')).toHaveAttribute('data-current-change', 'C4');
  });

  it('goes to the previous change on ArrowLeft and does not run off the start', async () => {
    render(<App changeset={sampleChangeset} />);
    const user = userEvent.setup();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByTestId('app-root')).toHaveAttribute('data-current-change', 'C1');
  });

  it('opens the file drawer from a MiniGraph node and closes it on Escape', async () => {
    render(<App changeset={sampleChangeset} />);
    const user = userEvent.setup();
    const explanation = screen.getByTestId('explanation');
    await user.click(within(explanation).getByTestId('node-db'));
    const drawer = screen.getByTestId('drawer');
    expect(drawer).toBeInTheDocument();
    expect(drawer).toHaveTextContent('src/db/payments.repo.ts');
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('drawer')).toBeNull();
  });
});
