// Saving without losing anything, however many people edit at once.
//   - Each save is turned into a list of changes (with what was there before) and kept on this device
//     until the server confirms it, so a lost connection or a closed page loses nothing.
//   - The server merges them (see changes.js there). Only a real clash comes back, and the person picks.

const SKIP = ['serial', 'spouses', 'children', 'links', 'coParent', '_scope'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const branch = (p, out = []) =>
{
  const { spouses, children, ...own } = p;
  out.push(own);
  [...(spouses || []), ...(children || [])].forEach(x => branch(x, out));
  return out;
};

/**
 * Whatever a file or a server holds, the pages draw text: numbers become text, anything else that does
 * not belong is dropped, so one bad value cannot stop the whole tree from showing. Changes `doc` itself.
 */
export function tidy(doc)
{
  if (!doc || !isObject(doc.rootPerson)) { if (doc) delete doc.rootPerson; return doc; }
  (function walk(p, depth)
  {
    for (const key of Object.keys(p))
    {
      const v = p[key];
      if (key === 'spouses' || key === 'children') { p[key] = Array.isArray(v) && depth < 80 ? v.filter(isObject) : []; p[key].forEach(x => walk(x, depth + 1)); }
      else if (key === 'links') p[key] = Array.isArray(v) ? v.filter(isObject) : [];
      else if (key === 'photos') p[key] = Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
      else if (key === 'serial' || key === 'coParent') { if (Number.isFinite(Number(v))) p[key] = Number(v); else delete p[key]; }
      else if (typeof v === 'number') p[key] = v ? String(v) : '';
      else if (typeof v !== 'string') delete p[key];
    }
  })(doc.rootPerson, 0);
  return doc;
}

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

/** Family name, tagline and each setting on its own, so two admins changing different ones both win. */
function docOps(before, after, path, ops)
{
  if (same(before, after)) return;
  const nested = (isObject(before) || before === undefined) && (isObject(after) || after === undefined);
  if (path.length < 3 && nested)
  {
    for (const k of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) docOps(before?.[k], after?.[k], [...path, k], ops);
  }
  else ops.push({ op: 'doc', path, value: after, was: before });
}

/** The changes that turn `saved` into `next`. Writers cannot delete this way (they ask instead). */
export function diffOps(saved, next, writer)
{
  const before = index(saved), after = index(next);
  const ops = [];
  for (const [serial, { p, parent, rel }] of after)
  {
    const old = before.get(serial)?.p;
    if (!old)
    {
      // a new branch goes in one piece, hung on the person who already exists
      if (parent && before.has(parent.serial)) ops.push({ op: 'add', parent: parent.serial, rel, person: p });
      continue;
    }
    const set = {}, unset = [], was = {};
    const note = (k) => { if (k in old) was[k] = old[k]; };
    for (const k of Object.keys(p)) if (!SKIP.includes(k) && !same(p[k], old[k])) { set[k] = p[k]; note(k); }
    for (const k of Object.keys(old)) if (!SKIP.includes(k) && !(k in p)) { unset.push(k); note(k); }
    if (p.coParent != null && p.coParent !== old.coParent) { set.coParent = p.coParent; note('coParent'); }
    if (p.coParent == null && old.coParent != null) ops.push({ op: 'unlink', serial, type: 'coparent' });
    if (Object.keys(set).length || unset.length) ops.push({ op: 'edit', serial, set, unset, was });
    const has = (list, l) => (list || []).some(x => x.type === l.type && x.serial === l.serial);
    for (const l of p.links || []) if (!has(old.links, l)) ops.push({ op: 'link', serial, type: l.type, other: l.serial });
    for (const l of old.links || []) if (!has(p.links, l)) ops.push({ op: 'unlink', serial, type: l.type, other: l.serial });
  }
  if (writer) return ops;
  // removed people: only the top of each removed branch
  for (const [serial, { p, parent }] of before)
    if (!after.has(serial) && parent && after.has(parent.serial)) ops.push({ op: 'delete', serial, was: branch(p) });
  for (const key of ['familyName', 'tagline', 'settings']) docOps(saved?.[key], next[key], [key], ops);
  const olds = new Map((saved?.events || []).map(e => [e.id, e]));
  for (const e of next.events || [])
  {
    if (!same(olds.get(e.id), e)) ops.push({ op: 'event', id: e.id, value: e, was: olds.get(e.id) ?? null });
    olds.delete(e.id);
  }
  for (const [id, e] of olds) ops.push({ op: 'event', id, value: null, was: e });
  return ops;
}

/** Swaps temporary serials (given by this page to new people) for the ones the server chose. */
function renumber(value, ids)
{
  if (Array.isArray(value)) value.forEach(v => renumber(v, ids));
  else if (isObject(value))
  {
    for (const k of ['serial', 'parent', 'other', 'coParent']) if (ids[value[k]] != null) value[k] = ids[value[k]];
    Object.values(value).forEach(v => renumber(v, ids));
  }
}

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch (e) { return []; } };

/**
 * @param cfg.key()      where this person's unsent changes are kept
 * @param cfg.writer()   true when removals must be asked for
 * @param cfg.data()     the tree on screen
 * @param cfg.post(body) sends a batch -> { status, body }
 * @param cfg.fetch(since) newer tree, or null
 * @param cfg.show(doc)  puts a server tree on screen
 * @param cfg.idle()     true when the screen may change under the person's hands
 * @param cfg.state(pending, conflicts)  for the chip
 * @param cfg.queued()   some request now waits for an admin
 */
export function createSync(cfg)
{
  let snapshot = 'null';          // the tree that `data` was last saved from
  let waiting = null;             // a newer server tree that arrived while the person was busy
  let busy = null;
  let memory = null;              // the queue, only when this browser refuses storage
  const clashKey = () => cfg.key() + ':clash';
  const queue = () => memory || read(cfg.key());
  const store = (key, list) =>
  {
    try { if (list.length) localStorage.setItem(key, JSON.stringify(list)); else localStorage.removeItem(key); return true; }
    catch (e) { return false; }
  };
  const keepQueue = (list) => { memory = store(cfg.key(), list) ? null : list; };
  const tell = () => cfg.state(queue().length, read(clashKey()));
  const addClashes = (list) => { if (list.length) store(clashKey(), [...read(clashKey()), ...list.map(c => ({ cid: crypto.randomUUID(), ...c }))]); };
  const unsaved = () => !!memory?.length;
  // the server takes at most 500 changes at a time, so a big paste goes in several goes
  const enqueue = (ops) =>
  {
    const list = [...queue()];
    for (let i = 0; i < ops.length; i += 500) list.push({ id: crypto.randomUUID(), ops: JSON.parse(JSON.stringify(ops.slice(i, i + 500))) });
    keepQueue(list);
  };

  function apply(doc)
  {
    if (!cfg.idle()) { waiting = doc; return; }
    waiting = null;
    tidy(doc);
    snapshot = JSON.stringify(doc);
    cfg.show(doc);
  }

  /** Records what changed on screen since the last save, then sends it. */
  function capture(extra = [])
  {
    const data = cfg.data();
    const ops = [...diffOps(JSON.parse(snapshot), data, cfg.writer()), ...extra];
    if (ops.length)
    {
      enqueue(ops);
      snapshot = JSON.stringify(data);
      tell();
    }
    return flush();
  }

  async function send()
  {
    let latest = null;
    for (let list = queue(); list.length; list = queue())
    {
      const batch = list[0];
      let res;
      try { res = await cfg.post(batch); } catch (e) { break; }               // offline: try again later
      if (res.status === 401 || res.status === 429 || res.status >= 500) break;
      const rest = queue().filter(b => b.id !== batch.id);
      if (res.status >= 400)
      {
        // refused: keep what was typed where the person can see it
        addClashes([{ kind: 'refused', reason: res.body.error || 'refused', ops: batch.ops }]);
        keepQueue(rest);
        latest = await cfg.fetch(0).catch(() => null);
        continue;
      }
      const { ids = {}, conflicts = [], doc, queued } = res.body;
      renumber(rest, ids);
      renumber(cfg.data(), ids);
      const known = JSON.parse(snapshot);
      renumber(known, ids);
      snapshot = JSON.stringify(known);
      addClashes(conflicts.map(c => ({ ...c, op: batch.ops[c.i] })));
      keepQueue(rest);
      if (queued) cfg.queued();
      latest = doc;
    }
    if (latest && !queue().length) apply(latest);
  }

  function flush()
  {
    if (!busy) busy = send().finally(() => { busy = null; tell(); });
    return busy;
  }

  return {
    capture,
    flush,
    /** The tree on screen now matches the server (just loaded, or replaced whole). */
    reset(doc) { snapshot = JSON.stringify(doc); waiting = null; flush(); },
    /** Sends what waits, then takes other people's changes. */
    async refresh(since)
    {
      await flush();
      if (queue().length || !cfg.idle()) return;
      if (waiting) return apply(waiting);
      const doc = await cfg.fetch(since).catch(() => null);
      if (doc) apply(doc);
    },
    unsaved,
    pending: () => queue().length,
    conflicts: () => read(clashKey()),
    /** The person decided. `mine` sends their value again, over what is there now. */
    resolve(cid, mine)
    {
      const all = read(clashKey());
      const c = all.find(x => x.cid === cid);
      store(clashKey(), all.filter(x => x.cid !== cid));
      if (c && mine) enqueue([again(c)]);
      tell();
      return flush();
    }
  };
}

/** The same change once more, now knowing what is there. */
function again(c)
{
  const op = c.op;
  if (c.kind === 'changed') return { ...op, force: true };
  if (op.op === 'doc') return { ...op, was: c.theirs };
  if (op.op === 'event') return { ...op, was: c.theirs ?? null };
  const k = c.field;
  const keeps = k in (op.set || {});
  return { op: 'edit', serial: c.serial, set: keeps ? { [k]: op.set[k] } : {}, unset: keeps ? [] : [k], was: c.theirs === undefined ? {} : { [k]: c.theirs } };
}
