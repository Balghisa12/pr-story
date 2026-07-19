import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { ChapterSpine } from './ChapterSpine';
import { sampleChangeset } from '../sample/changeset.sample';

const chapters = sampleChangeset.chapters!;
const changes = sampleChangeset.changes;
const blocks = sampleChangeset.blocks!;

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

  it('groups an expanded chapter by file, and lists only the current file\'s changes', () => {
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C1" onSelect={() => {}} />);
    // CH1 contains C1(payment.ts), C3(checkout.ts), C4(retry.job.ts) → three file rows
    expect(screen.getByTestId('file-group-CH1::src/services/payment.ts')).toBeInTheDocument();
    expect(screen.getByTestId('file-group-CH1::src/routes/checkout.ts')).toBeInTheDocument();
    // current file (payment.ts) is auto-expanded → its change is listed
    expect(screen.getByTestId('spine-row-C1')).toBeInTheDocument();
    // a sibling file stays collapsed → its change is NOT dumped into the list
    expect(screen.queryByTestId('spine-row-C3')).toBeNull();
    // a change in a collapsed chapter is not rendered at all
    expect(screen.queryByTestId('spine-row-C5')).toBeNull();
  });

  it('marks the current change active within its file group', () => {
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C3" onSelect={() => {}} />);
    expect(screen.getByTestId('spine-row-C3')).toHaveAttribute('aria-current', 'true');
  });

  it('renders the full chapter summary (not truncated)', () => {
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C1" onSelect={() => {}} />);
    expect(screen.getByText(chapters[0].summary)).toBeInTheDocument();
  });

  it('clicking a chapter enters it — selects the chapter\'s first change', async () => {
    const onSelect = vi.fn();
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C1" onSelect={onSelect} />);
    await userEvent.click(screen.getByTestId('chapter-head-CH2')); // CH2 = [C2]
    expect(onSelect).toHaveBeenCalledWith('C2');
  });

  it('the caret toggles the chapter without selecting a change', async () => {
    const onSelect = vi.fn();
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C1" onSelect={onSelect} />);
    await userEvent.click(screen.getByTestId('chapter-toggle-CH2')); // fold/unfold only
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('renders logical blocks (title + explanation) with member changes nested, when blocks are given', () => {
    // CH1 → payment.ts is current+open; B1 groups C1,C2 there with an explanation
    render(<ChapterSpine chapters={chapters} changes={changes} blocks={blocks} currentId="C1" onSelect={() => {}} />);
    expect(screen.getByTestId('block-B1')).toBeInTheDocument();
    expect(screen.getByText('Dedup processPayment on a key')).toBeInTheDocument();
    expect(screen.getByText(blocks[0].explanation)).toBeInTheDocument();
    expect(screen.getByTestId('spine-row-C1')).toBeInTheDocument(); // member nested under the block
  });

  it('clicking a block head selects its first member', async () => {
    const onSelect = vi.fn();
    render(<ChapterSpine chapters={chapters} changes={changes} blocks={blocks} currentId="C1" onSelect={onSelect} />);
    await userEvent.click(screen.getByTestId('block-head-B1'));
    expect(onSelect).toHaveBeenCalledWith('C1');
  });

  it('falls back to a flat change list when no blocks are provided', () => {
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C1" onSelect={() => {}} />);
    expect(screen.queryByTestId('block-B1')).toBeNull();
    expect(screen.getByTestId('spine-row-C1')).toBeInTheDocument();
  });

  it('expands a file on click and selects a member change', async () => {
    const onSelect = vi.fn();
    render(<ChapterSpine chapters={chapters} changes={changes} currentId="C1" onSelect={onSelect} />);
    await userEvent.click(screen.getByTestId('chapter-head-CH3'));                 // open chapter
    await userEvent.click(screen.getByTestId('file-head-CH3::test/payment.test.ts')); // open file
    await userEvent.click(screen.getByTestId('spine-row-C5'));
    expect(onSelect).toHaveBeenCalledWith('C5');
  });
});
