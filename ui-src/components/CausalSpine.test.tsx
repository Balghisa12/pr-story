import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { CausalSpine } from './CausalSpine';
import { orderedChanges } from '../App';
import { sampleChangeset } from '../sample/changeset.sample';

const changes = orderedChanges(sampleChangeset);

describe('CausalSpine', () => {
  it('renders a row per change and marks the current one', () => {
    render(<CausalSpine changes={changes} currentId="C1" onSelect={() => {}} />);
    expect(screen.getByTestId('spine-row-C1')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('spine-row-C5')).toHaveAttribute('aria-current', 'false');
  });

  it('indents derived changes', () => {
    render(<CausalSpine changes={changes} currentId="C1" onSelect={() => {}} />);
    expect(screen.getByTestId('spine-row-C3')).toHaveAttribute('data-derived', 'true');
    expect(screen.getByTestId('spine-row-C1')).toHaveAttribute('data-derived', 'false');
  });

  it('calls onSelect with the change id when a row is clicked', async () => {
    const onSelect = vi.fn();
    render(<CausalSpine changes={changes} currentId="C1" onSelect={onSelect} />);
    await userEvent.click(screen.getByTestId('spine-row-C4'));
    expect(onSelect).toHaveBeenCalledWith('C4');
  });
});
