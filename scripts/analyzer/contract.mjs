import { Node } from 'ts-morph';

// ts-morph prints imported types as `import("/abs/path/to/mod").Name`. The absolute
// path is machine-specific (and, for temp-dir projects, non-deterministic), so strip the
// qualifier down to the bare type name — deterministic and readable.
function stripImportQualifiers(t) {
  return t.replace(/import\("[^"]*"\)\./g, '');
}

function safeTypeText(getter) {
  try { const t = getter(); return t && t.length ? stripImportQualifiers(t) : 'unknown'; } catch { return 'unknown'; }
}

// Collect thrown expression texts inside a declaration body (best-effort).
function thrownTypes(decl) {
  const out = [];
  const body = typeof decl.getBody === 'function' ? decl.getBody() : undefined;
  if (!body) return out;
  body.forEachDescendant((n) => {
    if (Node.isThrowStatement(n)) {
      const e = n.getExpression();
      out.push(e ? e.getText().split('(')[0].trim() : 'throw');
    }
  });
  return out;
}

export function fingerprint(decl) {
  if (!decl) return { params: [], returnType: 'unknown', thrownTypes: [], enumMembers: [], resolved: false };
  if (Node.isEnumDeclaration(decl)) {
    return { params: [], returnType: 'enum', thrownTypes: [], enumMembers: decl.getMembers().map((m) => m.getName()), resolved: true };
  }
  let resolved = true;
  const params = (decl.getParameters?.() ?? []).map((pm) => {
    const type = safeTypeText(() => pm.getType().getText(pm));
    if (type === 'unknown') resolved = false;
    return { name: pm.getName(), type, optional: pm.isOptional() || pm.hasInitializer() };
  });
  const returnType = safeTypeText(() => decl.getReturnType().getText(decl));
  if (returnType === 'unknown') resolved = false;
  return { params, returnType, thrownTypes: thrownTypes(decl), enumMembers: [], resolved };
}

function sig(fp) {
  const ps = fp.params.map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type}`).join(', ');
  const ret = fp.returnType && fp.returnType !== 'unknown' ? `: ${fp.returnType}` : '';
  const en = fp.enumMembers.length ? ` {${fp.enumMembers.join(', ')}}` : '';
  return `(${ps})${ret}${en}`;
}

export function diffContract(was, now) {
  const wasText = sig(was);
  const nowText = sig(now);
  if (wasText === nowText && JSON.stringify(was.thrownTypes) === JSON.stringify(now.thrownTypes)) {
    return { changed: false, breaking: false, wasText, nowText };
  }
  let breaking = false;

  // params: removed / renamed at an index → breaking; added required → breaking; type change → breaking (conservative)
  const maxLen = Math.max(was.params.length, now.params.length);
  for (let i = 0; i < maxLen; i++) {
    const a = was.params[i];
    const b = now.params[i];
    if (a && !b) breaking = true;                                   // removed a param
    else if (!a && b) { if (!b.optional) breaking = true; }         // added required param
    else if (a && b) {
      if (a.name !== b.name) breaking = true;                       // renamed (positional callers unaffected, but keyword/refactors break)
      if (a.type !== b.type) breaking = true;                       // input type change (conservative: any change is breaking)
      if (!a.optional && b.optional === false && a.optional !== b.optional) breaking = true;
    }
  }
  // enum member removed → breaking
  for (const m of was.enumMembers) if (!now.enumMembers.includes(m)) breaking = true;
  // added thrown type → breaking (new exception consumers must handle)
  for (const t of now.thrownTypes) if (!was.thrownTypes.includes(t)) breaking = true;
  // NOTE: return-type-only changes and widened inputs are marked (changed) but NOT breaking here.

  return { changed: true, breaking, wasText, nowText };
}
