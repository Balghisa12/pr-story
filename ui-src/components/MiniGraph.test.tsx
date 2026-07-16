import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { MiniGraph } from './MiniGraph';
import { sampleChangeset } from '../sample/changeset.sample';

const c1 = sampleChangeset.changes.find((c) => c.id === 'C1')!;

describe('MiniGraph', () => {
  it('renders only the change subgraph (focus + blast radius), not the whole file graph', () => {
    render(
      <MiniGraph graph={sampleChangeset.graph} focus={c1.focus}
        highlightNodes={c1.nodes} highlightEdges={c1.edges} onSelectFile={() => {}} />,
    );
    for (const id of c1.nodes) {
      expect(screen.getByTestId(`node-${id}`)).toBeInTheDocument();
    }
    // 'tests' is in the full graph but not in C1's neighbourhood → must NOT render
    expect(screen.queryByTestId('node-tests')).toBeNull();
    expect(screen.getByTestId('node-payment')).toHaveAttribute('data-focus', 'true');
  });

  it('colours a risk node red', () => {
    render(
      <MiniGraph graph={sampleChangeset.graph} focus={c1.focus}
        highlightNodes={c1.nodes} highlightEdges={c1.edges} riskNodes={['retryJob']} onSelectFile={() => {}} />,
    );
    expect(screen.getByTestId('node-retryJob')).toHaveAttribute('data-risk', 'true');
  });

  it("renders the change's own edges (hot) and nothing from the full graph", () => {
    render(
      <MiniGraph graph={sampleChangeset.graph} focus="payment" highlightNodes={['checkout']}
        highlightEdges={[['payment', 'checkout']]} onSelectFile={() => {}} />,
    );
    expect(screen.getByTestId('edge-payment-checkout')).toHaveAttribute('data-hot', 'true');
    // an edge that exists in the full graph but isn't this change's edge is not drawn
    expect(screen.queryByTestId('edge-tests-payment')).toBeNull();
  });

  it('shows a placeholder (no SVG nodes) when the change has no downstream impact', () => {
    render(
      <MiniGraph graph={sampleChangeset.graph} focus="payment" highlightNodes={[]}
        highlightEdges={[]} onSelectFile={() => {}} />,
    );
    expect(screen.getByTestId('graph-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('node-payment')).toBeNull();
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
