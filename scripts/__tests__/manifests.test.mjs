import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const plugin = JSON.parse(readFileSync('.claude-plugin/plugin.json', 'utf8'));
const market = JSON.parse(readFileSync('.claude-plugin/marketplace.json', 'utf8'));

describe('plugin manifest', () => {
  it('names the plugin and has a description + semver version', () => {
    expect(plugin.name).toBe('pr-walkthrough');
    expect(typeof plugin.description).toBe('string');
    expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('marketplace manifest', () => {
  it('lists the pr-walkthrough plugin sourced from the repo root', () => {
    expect(market.name).toBe('pr-walkthrough');
    expect(Array.isArray(market.plugins)).toBe(true);
    const entry = market.plugins.find((p) => p.name === 'pr-walkthrough');
    expect(entry).toBeTruthy();
    expect(entry.source).toBe('./');
    // plugin.json and marketplace entry must agree on version (claude plugin tag checks this)
    expect(entry.version).toBe(plugin.version);
  });
});
