import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { FileDrawer } from './FileDrawer';
import { sampleChangeset } from '../sample/changeset.sample';

describe('FileDrawer', () => {
  it('shows a placeholder when role is null and lists touched lines', () => {
    render(<FileDrawer changeset={sampleChangeset} fileId="payment"
      onSelectFile={() => {}} onSelectChange={() => {}} onClose={() => {}} />);
    expect(screen.getByText(/not yet generated/i)).toBeInTheDocument();
    expect(screen.getByText(/dedup guard/)).toBeInTheDocument();
  });

  it('navigates to a correlated file when a calledBy item is clicked', async () => {
    const onSelectFile = vi.fn();
    render(<FileDrawer changeset={sampleChangeset} fileId="payment"
      onSelectFile={onSelectFile} onSelectChange={() => {}} onClose={() => {}} />);
    await userEvent.click(screen.getByTestId('calledBy-checkout'));
    expect(onSelectFile).toHaveBeenCalledWith('checkout');
  });

  it('jumps to a change when a changed-in item is clicked', async () => {
    const onSelectChange = vi.fn();
    render(<FileDrawer changeset={sampleChangeset} fileId="payment"
      onSelectFile={() => {}} onSelectChange={onSelectChange} onClose={() => {}} />);
    await userEvent.click(screen.getByTestId('change-C1'));
    expect(onSelectChange).toHaveBeenCalledWith('C1');
  });

  it('calls onClose when the close button is clicked', async () => {
    const onClose = vi.fn();
    render(<FileDrawer changeset={sampleChangeset} fileId="payment"
      onSelectFile={() => {}} onSelectChange={() => {}} onClose={onClose} />);
    await userEvent.click(screen.getByTestId('drawer-close'));
    expect(onClose).toHaveBeenCalled();
  });
});
