// A reference-search budget. ts-morph's findReferences() scans the whole program per call, so on
// a large monorepo the reachability/causal passes spin indefinitely. Every expensive probe goes
// through this budget, which stops issuing new findReferences calls once a wall-clock deadline or
// a total-call cap is hit — guaranteeing termination with partial (but valid) results.
//
// Defaults are generous enough that normal repos never hit them (the sample fixture does <50
// calls in <1s), so existing output is unchanged; only pathological repos trip the guard.
export function makeBudget({ timeoutMs = 120_000, maxRefCalls = 4000 } = {}) {
  const deadline = Date.now() + Math.max(0, timeoutMs);
  const cap = Math.max(0, maxRefCalls);
  let calls = 0;
  const reasons = new Set();

  const ok = () => {
    if (calls >= cap) { reasons.add('call-cap'); return false; }
    if (Date.now() > deadline) { reasons.add('timeout'); return false; }
    return true;
  };

  return {
    // Run decl.findReferences() only if the budget allows. Returns the references array, or
    // null when the budget is exhausted (caller should treat that as "unknown → partial").
    refs(decl) {
      if (!decl || typeof decl.findReferences !== 'function') return [];
      if (!ok()) return null;
      calls++;
      return decl.findReferences();
    },
    exhausted: () => !ok(),
    reasons: () => [...reasons],
    calls: () => calls,
  };
}

// An unlimited budget — the default when a caller doesn't supply one (keeps existing call sites
// and tests behaving exactly as before).
export function unlimitedBudget() {
  return makeBudget({ timeoutMs: Number.MAX_SAFE_INTEGER, maxRefCalls: Number.MAX_SAFE_INTEGER });
}
