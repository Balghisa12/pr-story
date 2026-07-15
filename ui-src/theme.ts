// Design system for the PR walkthrough — "a precision instrument that reads like a story".
// Editorial serif for narrative, a warm grotesque for UI, mono for code; a layered dark
// palette with the change-type semantics (amber=primary, cyan=derived, violet=inferred).
export const typeColor = {
  primary: '#f2b23e', // amber — the intent of the PR
  derived: '#33c6da', // cyan — mechanical consequence
  inferred: '#a97ff2', // violet — AI-inferred, unverified
} as const;

export const css = `
:root {
  /* layered surfaces (near-black with a cool undertone) */
  --bg: #090c12;
  --panel: #0d111a;
  --raised: #131824;
  --chip: #1a2130;
  --hover: #151b27;
  /* ink */
  --fg: #e9edf5;
  --fg-dim: #94a1b6;
  --fg-mute: #5d6779;
  /* structure */
  --line: #1f2634;
  --line-strong: #2b3444;
  /* change-type accents */
  --amber: ${typeColor.primary};
  --cyan: ${typeColor.derived};
  --violet: ${typeColor.inferred};
  --amber-soft: rgba(242,178,62,.13);
  --cyan-soft: rgba(51,198,218,.13);
  --violet-soft: rgba(169,127,242,.13);
  /* diff */
  --add: #43b877;
  --del: #e5595f;
  --add-bg: rgba(67,184,119,.10);
  --del-bg: rgba(229,89,95,.10);
  /* type */
  --display: "Fraunces", "Iowan Old Style", Georgia, serif;
  --sans: "Hanken Grotesk", ui-sans-serif, system-ui, sans-serif;
  --mono: "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace;
  --radius: 9px;
}
* { box-sizing: border-box; }
html, body { height: 100%; }
body {
  margin: 0;
  color: var(--fg);
  font-family: var(--sans);
  font-size: 14px;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
  background:
    radial-gradient(1100px 560px at 12% -12%, rgba(242,178,62,.055), transparent 60%),
    radial-gradient(900px 520px at 100% -6%, rgba(51,198,218,.05), transparent 55%),
    var(--bg);
  background-attachment: fixed;
}

/* three-column app framed by a slim top bar */
.app { display: flex; flex-direction: column; height: 100vh; }
.grid { display: grid; grid-template-columns: 320px 1fr 384px; flex: 1; min-height: 0; }
.col { overflow-y: auto; border-right: 1px solid var(--line); min-height: 0; }
.col:last-child { border-right: 0; }

.topbar {
  display: flex; align-items: baseline; gap: 14px;
  padding: 12px 20px; border-bottom: 1px solid var(--line);
  background: linear-gradient(180deg, var(--panel), rgba(13,17,26,0));
}

/* type helpers */
.mono { font-family: var(--mono); font-size: 12.5px; font-feature-settings: "liga" 0; }
.display { font-family: var(--display); font-optical-sizing: auto; }
.eyebrow {
  font-size: 10.5px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase;
  color: var(--fg-mute);
}

/* pills & badges */
.badge {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 600;
  letter-spacing: .03em; border: 1px solid var(--line-strong); color: var(--fg-dim);
}
.badge .dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.pill {
  border: 1px solid var(--line-strong); border-radius: 7px; padding: 3px 9px;
  cursor: pointer; background: var(--chip); color: var(--fg-dim);
  font-family: var(--mono); font-size: 11.5px; letter-spacing: .02em;
  transition: border-color .15s ease, color .15s ease, background .15s ease, transform .1s ease;
}
.pill:hover { color: var(--fg); border-color: var(--fg-mute); background: var(--hover); }
.pill:active { transform: translateY(1px); }

/* motion */
@keyframes rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.rise { animation: rise .38s cubic-bezier(.22,.61,.36,1) both; }
@media (prefers-reduced-motion: reduce) { .rise { animation: none; } }

/* thin scrollbars */
.col::-webkit-scrollbar, .drawer::-webkit-scrollbar { width: 9px; }
.col::-webkit-scrollbar-thumb, .drawer::-webkit-scrollbar-thumb {
  background: var(--line-strong); border-radius: 9px; border: 2px solid transparent; background-clip: padding-box;
}
.col::-webkit-scrollbar-thumb:hover, .drawer::-webkit-scrollbar-thumb:hover { background: var(--fg-mute); }

a { color: var(--cyan); }

/* causal spine rows */
.spine-row:hover { background: var(--hover); }

/* clickable impacted-file rows */
.impact-file:hover { color: var(--fg) !important; }
.impact-file:hover span:last-child { color: var(--cyan) !important; }

/* segmented Unified/Split toggle */
.seg { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--line-strong);
  border-radius: 8px; background: var(--panel); cursor: pointer; }
.seg span { font-family: var(--mono); font-size: 11px; padding: 3px 10px; border-radius: 6px;
  color: var(--fg-mute); transition: color .15s ease, background .15s ease; }
.seg .seg-on { background: var(--chip); color: var(--fg); }

/* diff container */
.codeblock { border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden;
  background: var(--panel); padding: 8px 0; }

/* file drawer entrance */
@keyframes slidein { from { transform: translateX(26px); opacity: 0; } to { transform: none; opacity: 1; } }
.drawer-in { animation: slidein .28s cubic-bezier(.22,.61,.36,1) both; }
@media (prefers-reduced-motion: reduce) { .drawer-in { animation: none; } }
`;
