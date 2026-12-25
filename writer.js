// A writer sees only part of the tree, so they never send it back whole: they send what changed, and the
// server applies it to the full tree. Removing something only asks an admin.

const SKIP = ['serial', 'spouses', 'children', 'links', 'coParent', 'mark', '_scope'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function index(doc)
{
  const map = new Map();
  (function walk(p, parent, rel)
  {
    if (!p) return;
    map.set(p.serial, { p, parent, rel });
    (p.spouses || []).forEach(s => walk(s, p, 'spouse'));
    (p.children || []).forEach(c => walk(c, p, 'child'));
  })(doc?.rootPerson, null, '');
  return map;
}

/** The changes that turn `saved` (what the server showed) into `next` (what is on screen). */
export function diffOps(saved, next)
{
  const before = index(saved);
  const ops = [];
  for (const [serial, { p, parent, rel }] of index(next))
  {
    const old = before.get(serial)?.p;
    if (!old)
    {
      // a new branch goes in one piece, hung on the person who already exists
      if (parent && before.has(parent.serial)) ops.push({ op: 'add', parent: parent.serial, rel, person: p });
      continue;
    }
    const set = {}, unset = [];
    for (const k of Object.keys(p)) if (!SKIP.includes(k) && !same(p[k], old[k])) set[k] = p[k];
    for (const k of Object.keys(old)) if (!SKIP.includes(k) && !(k in p)) unset.push(k);
    if (p.coParent != null && p.coParent !== old.coParent) set.coParent = p.coParent;
    if (p.coParent == null && old.coParent != null) ops.push({ op: 'unlink', serial, type: 'coparent' });
    if (Object.keys(set).length || unset.length) ops.push({ op: 'edit', serial, set, unset });
    const has = (list, l) => (list || []).some(x => x.type === l.type && x.serial === l.serial);
    for (const l of p.links || []) if (!has(old.links, l)) ops.push({ op: 'link', serial, type: l.type, other: l.serial });
    for (const l of old.links || []) if (!has(p.links, l)) ops.push({ op: 'unlink', serial, type: l.type, other: l.serial });
  }
  return ops;
}

/** Swaps the temporary serials this page gave new people for the ones the server chose. */
export function renumber(doc, ids)
{
  const real = (s) => ids[s] ?? s;
  const fresh = new Set(Object.keys(ids).map(Number));
  const nodes = [...index(doc).values()];
  for (const { p } of nodes)
  {
    if (fresh.has(p.serial)) p.serial = real(p.serial);
    if (p.coParent != null) p.coParent = real(p.coParent);
    (p.links || []).forEach(l => { l.serial = real(l.serial); });
  }
}
