// Cool blue-slate dark theme + change-type color encoding. Injected once via <style>.
export const typeColor = {
  primary: '#f5b642', // amber
  derived: '#3ec8d8', // cyan
  inferred: '#a879f0', // violet
} as const;

export const css = `
:root {
  --bg: #0d1420; --bg-2: #141d2e; --bg-3: #1b2740;
  --fg: #e6edf7; --fg-dim: #94a3bc; --line: #24324a;
  --amber: ${typeColor.primary}; --cyan: ${typeColor.derived}; --violet: ${typeColor.inferred};
  --mono: ui-monospace, "SF Mono", Menlo, monospace;
  --sans: ui-sans-serif, system-ui, sans-serif;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font-family: var(--sans); }
.app { display: grid; grid-template-columns: 300px 1fr 360px; height: 100vh; }
.col { overflow-y: auto; border-right: 1px solid var(--line); }
.col:last-child { border-right: 0; }
.mono { font-family: var(--mono); font-size: 12.5px; }
.badge { display: inline-block; padding: 1px 7px; border-radius: 999px; font-size: 11px; }
.pill { border: 1px solid var(--line); border-radius: 6px; padding: 2px 8px; cursor: pointer;
  background: var(--bg-3); color: var(--fg); font-size: 12px; }
`;
