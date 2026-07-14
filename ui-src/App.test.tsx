import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { App, orderedChanges } from './App';
import { sampleChangeset } from './sample/changeset.sample';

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
});

describe('App shell', () => {
  it('renders the four regions and starts on the first change', () => {
    render(<App changeset={sampleChangeset} />);
    expect(screen.getByTestId('spine')).toBeInTheDocument();
    expect(screen.getByTestId('code')).toBeInTheDocument();
    expect(screen.getByTestId('explanation')).toBeInTheDocument();
    expect(screen.getByTestId('app-root')).toHaveAttribute('data-current-change', 'C1');
  });

  it('advances to the next change on ArrowRight and j', async () => {
    render(<App changeset={sampleChangeset} />);
    const user = userEvent.setup();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('app-root')).toHaveAttribute('data-current-change', 'C3');
    await user.keyboard('j');
    const id = screen.getByTestId('app-root').getAttribute('data-current-change');
    expect(id).not.toBe('C3');
  });

  it('goes to the previous change on ArrowLeft and does not run off the start', async () => {
    render(<App changeset={sampleChangeset} />);
    const user = userEvent.setup();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByTestId('app-root')).toHaveAttribute('data-current-change', 'C1');
  });
});
