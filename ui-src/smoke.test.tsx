import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';

function Hello() {
  return <div>hello walkthrough</div>;
}

describe('test harness', () => {
  it('renders a React component into jsdom', () => {
    render(<Hello />);
    expect(screen.getByText('hello walkthrough')).toBeInTheDocument();
  });
});
