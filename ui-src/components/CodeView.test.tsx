import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { CodeView } from './CodeView';
import { sampleChangeset } from '../sample/changeset.sample';

const c1 = sampleChangeset.changes.find((c) => c.id === 'C1')!;

describe('CodeView', () => {
  it('renders diff lines tagged by type', () => {
    render(<CodeView change={c1} viewMode="unified" onToggleView={() => {}} onOpenFile={() => {}} />);
    const added = screen.getAllByTestId('diff-line').filter((el) => el.getAttribute('data-t') === 'add');
    expect(added.length).toBeGreaterThan(0);
  });

  it('shows split panes in split mode', () => {
    render(<CodeView change={c1} viewMode="split" onToggleView={() => {}} onOpenFile={() => {}} />);
    expect(screen.getByTestId('pane-before')).toBeInTheDocument();
    expect(screen.getByTestId('pane-after')).toBeInTheDocument();
  });

  it('calls onToggleView when the toggle is clicked', async () => {
    const onToggleView = vi.fn();
    render(<CodeView change={c1} viewMode="unified" onToggleView={onToggleView} onOpenFile={() => {}} />);
    await userEvent.click(screen.getByTestId('toggle-view'));
    expect(onToggleView).toHaveBeenCalled();
  });

  it('expands a call site to reveal its snippet', async () => {
    render(<CodeView change={c1} viewMode="unified" onToggleView={() => {}} onOpenFile={() => {}} />);
    expect(screen.queryByText(/idempotency-key/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('callsite-0'));
    expect(screen.getByText(/idempotency-key/)).toBeInTheDocument();
  });
});
