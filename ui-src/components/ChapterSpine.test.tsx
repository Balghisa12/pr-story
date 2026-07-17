import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { ChapterSpine } from './ChapterSpine';
import { sampleChangeset } from '../sample/changeset.sample';

const chapters = sampleChangeset.chapters!;
const changes = sampleChangeset.changes;

describe('ChapterSpine', () => {
  it('renders the chapters as a table of contents (chapter rows, not a flat change list)', () => {
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C1" onSelect={() => {}} />);
    for (const ch of chapters) expect(screen.getByTestId(`chapter-${ch.id}`)).toBeInTheDocument();
    expect(screen.getByText('Make charges idempotent')).toBeInTheDocument();
  });

  it('shows a risk dot only on a high-severity chapter', () => {
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C1" onSelect={() => {}} />);
    expect(screen.getByTestId('chapter-risk-CH1')).toBeInTheDocument(); // CH1 is high
    expect(screen.queryByTestId('chapter-risk-CH2')).toBeNull();        // CH2 null → no dot
  });

  it('expands the current chapter and reveals its member changes, collapses others', () => {
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C1" onSelect={() => {}} />);
    // CH1 (contains current C1) is open → its members render
    expect(screen.getByTestId('spine-row-C1')).toBeInTheDocument();
    expect(screen.getByTestId('spine-row-C3')).toBeInTheDocument();
    // CH3's member C5 is in a collapsed chapter → not rendered
    expect(screen.queryByTestId('spine-row-C5')).toBeNull();
  });

  it('marks the current change active within its chapter', () => {
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C3" onSelect={() => {}} />);
    expect(screen.getByTestId('spine-row-C3')).toHaveAttribute('aria-current', 'true');
  });

  it('toggles a chapter open on click and selects a member', async () => {
    const onSelect = vi.fn();
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C1" onSelect={onSelect} />);
    await userEvent.click(screen.getByTestId('chapter-head-CH3')); // open CH3
    await userEvent.click(screen.getByTestId('spine-row-C5'));
    expect(onSelect).toHaveBeenCalledWith('C5');
  });
});
