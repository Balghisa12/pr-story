import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Root } from './Root';
import { sampleChangeset } from './sample/changeset.sample';

afterEach(() => vi.unstubAllGlobals());

describe('Root', () => {
  it('renders the fetched changeset (no demo banner)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => sampleChangeset })));
    render(<Root />);
    await waitFor(() => expect(screen.getByTestId('spine')).toBeInTheDocument());
    expect(screen.queryByTestId('demo-banner')).not.toBeInTheDocument();
  });

  it('falls back to sample data with a demo banner on 404', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
    render(<Root />);
    await waitFor(() => expect(screen.getByTestId('spine')).toBeInTheDocument());
    expect(screen.getByTestId('demo-banner')).toBeInTheDocument();
  });

  it('shows an error state on a non-404 failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
    render(<Root />);
    await waitFor(() => expect(screen.getByTestId('load-error')).toBeInTheDocument());
  });
});
