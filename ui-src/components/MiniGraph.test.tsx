import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { MiniGraph } from './MiniGraph';
import { sampleChangeset } from '../sample/changeset.sample';

const c1 = sampleChangeset.changes.find((c) => c.id === 'C1')!;

describe('MiniGraph', () => {
  it('renders a node for every graph node and marks the focus', () => {
    render(
      <MiniGraph graph={sampleChangeset.graph} focus={c1.focus}
        highlightNodes={c1.nodes} highlightEdges={c1.edges} onSelectFile={() => {}} />,
    );
    for (const n of sampleChangeset.graph.nodes) {
      expect(screen.getByTestId(`node-${n.id}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId('node-payment')).toHaveAttribute('data-focus', 'true');
  });

  it('dims nodes that are not highlighted for the current change', () => {
    render(
      <MiniGraph graph={sampleChangeset.graph} focus={c1.focus}
        highlightNodes={c1.nodes} highlightEdges={c1.edges} onSelectFile={() => {}} />,
    );
    // 'tests' is not in C1.nodes → dimmed.
    expect(screen.getByTestId('node-tests')).toHaveAttribute('data-dim', 'true');
    expect(screen.getByTestId('node-payment')).toHaveAttribute('data-dim', 'false');
  });

  it('highlights an edge even when given in reversed endpoint order', () => {
    render(
      <MiniGraph graph={sampleChangeset.graph} focus="payment" highlightNodes={[]}
        // graph.edges lists ['checkout','payment']; pass it reversed.
        highlightEdges={[['payment', 'checkout']]} onSelectFile={() => {}} />,
    );
    expect(screen.getByTestId('edge-checkout-payment')).toHaveAttribute('data-hot', 'true');
    expect(screen.getByTestId('edge-tests-payment')).toHaveAttribute('data-hot', 'false');
  });

  it('calls onSelectFile when a node is clicked', async () => {
    const onSelectFile = vi.fn();
    render(
      <MiniGraph graph={sampleChangeset.graph} focus={c1.focus}
        highlightNodes={c1.nodes} highlightEdges={c1.edges} onSelectFile={onSelectFile} />,
    );
    await userEvent.click(screen.getByTestId('node-db'));
    expect(onSelectFile).toHaveBeenCalledWith('db');
  });
});
