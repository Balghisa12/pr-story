import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Explanation } from './Explanation';
import { typeColor } from '../theme';
import { sampleChangeset } from '../sample/changeset.sample';

const c1 = sampleChangeset.changes.find((c) => c.id === 'C1')!;
const c5 = sampleChangeset.changes.find((c) => c.id === 'C5')!;

describe('Explanation', () => {
  it('shows the why text and its source badge', () => {
    render(<Explanation change={c1} onSelectChange={() => {}} />);
    expect(screen.getByTestId('why-source')).toHaveAttribute('data-source', 'pr');
    expect(screen.getByText(/double-billing/)).toBeInTheDocument();
  });

  it('flags inferred whys in violet', () => {
    render(<Explanation change={c5} onSelectChange={() => {}} />);
    const badge = screen.getByTestId('why-source');
    expect(badge).toHaveAttribute('data-source', 'inferred');
    expect(badge).toHaveStyle({ color: typeColor.inferred });
  });

  it('lists entry points and impacted files', () => {
    render(<Explanation change={c1} onSelectChange={() => {}} />);
    expect(screen.getByText('POST /checkout')).toBeInTheDocument();
    expect(screen.getByText('src/routes/checkout.ts')).toBeInTheDocument();
  });

  it('calls onSelectChange when a relates chip is clicked', async () => {
    const onSelectChange = vi.fn();
    render(<Explanation change={c1} onSelectChange={onSelectChange} />);
    await userEvent.click(screen.getByTestId('relate-C3'));
    expect(onSelectChange).toHaveBeenCalledWith('C3');
  });
});
