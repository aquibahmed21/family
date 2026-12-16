// Extra features that sit beside the tree: person sheet (profile, story, photos, share), the Overview
// view (upcoming dates, statistics, timeline), suggestions from visitors, and the admin inbox with
// version history. script.js hands this module what it needs through initExtras().
import { serverFetch, currentFamily, getSession, h, overlay, say, status, api } from './session.js';
import { hydratePictures, isPictureId } from './photos.js';

let X = null;
export function initExtras(hooks)
{
  X = hooks;
  refreshInboxBadge();
}

// ---- small helpers ---------------------------------------------------------------------------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parseDate = (s) =>
{
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
};
const fmt = (p) => p ? `${p.d} ${MONTHS[p.m - 1]} ${p.y}` : '';
const startOfToday = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
const firstWord = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const isGone = (m) => !!(m && ((m.dod && String(m.dod).trim()) || String(m.status || '').toLowerCase() === 'deceased'));
const pluralize = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** The next time a day-of-year comes round, today included. Feb 29 falls back to Feb 28 in other years. */
function nextOccurrence(p, from = startOfToday())
{
  for (let y = from.getFullYear(); y <= from.getFullYear() + 1; y++)
  {
    let d = new Date(y, p.m - 1, p.d);
    if (p.m === 2 && p.d === 29 && d.getMonth() !== 1) d = new Date(y, 1, 28);
    if (d >= from) return d;
  }
  return null;
}
const daysBetween = (a, b) => Math.round((b - a) / 86400000);

function say2(el, text, bad) { if (el) { el.textContent = text; el.classList.toggle('ok', !bad); } }

// ===================================================================================================
// 1. Share a person
// ===================================================================================================
export function shareLink(serial)
{
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('family', currentFamily() || '');
  u.searchParams.set('person', String(serial));
  return u.toString();
}

export async function sharePerson(m, btn)
{
  const url = shareLink(m.serial);
  const title = (m.name || 'Family member') + ' · family tree';
  try
  {
    if (navigator.share) { await navigator.share({ title, url }); return; }
  }
  catch (e) { if (e && e.name === 'AbortError') return; }
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; }
  catch (e)
  {
    const t = h('textarea', { style: 'position:fixed;opacity:0' });
    t.value = url;
    document.body.append(t);
    t.select();
    try { ok = document.execCommand('copy'); } catch (e2) { /* blocked */ }
    t.remove();
  }
  if (btn)
  {
    const old = btn.innerHTML;
    btn.innerHTML = ok ? '<i class="fas fa-check"></i> Link copied' : '<i class="fas fa-triangle-exclamation"></i> Could not copy';
    setTimeout(() => { btn.innerHTML = old; }, 1800);
  }
}

// ===================================================================================================
// 2. Person sheet: profile, life story, pictures, relatives, share, suggest a correction
// ===================================================================================================
export function openPerson(path)
{
  const m = X.person(path);
  if (!m) return;
  const info = X.members().find(x => x.path === path) || {};
  const gone = isGone(m);
  const born = parseDate(m.dob), died = parseDate(m.dod);
  const age = X.ageOf(m);

  const photos = [...new Set([m.image, ...(Array.isArray(m.photos) ? m.photos : [])].filter(isPictureId))];
  const avatar = h('div', { class: 'ps-avatar ' + (m.gender === 'Female' ? 'female' : 'male') + (gone ? ' deceased' : '') });
  if (m.image && isPictureId(m.image))
  {
    avatar.append(h('img', { 'data-picture': m.image, alt: '' }), h('span', { hidden: true }, (m.name || '?').charAt(0).toUpperCase()));
  }
  else avatar.textContent = (m.name || '?').trim().charAt(0).toUpperCase();

  const tags = [m.gender, m.maritalStatus, m.religion].filter(Boolean).map(t => h('span', { class: 'result-tag' }, t));
  tags.push(h('span', { class: 'result-tag life ' + (gone ? 'deceased' : 'alive') }, gone ? 'Deceased' : 'Alive'));

  const facts = [];
  const fact = (icon, label, value) => value ? facts.push(h('div', { class: 'ps-fact' }, h('i', { class: 'fas fa-' + icon }), h('span', { class: 'ps-fact-l' }, label), h('span', { class: 'ps-fact-v' }, value))) : 0;
  fact('cake-candles', 'Born', fmt(born) + (age != null && !gone ? ` (age ${age})` : ''));
  fact('dove', 'Died', fmt(died) + (age != null && gone ? ` (aged ${age})` : ''));
  fact('ring', 'Anniversary', fmt(parseDate(m.anniversary)));
  fact('phone', 'Phone', m.phone);
  fact('envelope', 'Email', m.email);
  fact('location-dot', 'Place', m.address);
  fact('hashtag', 'Serial', m.serial != null ? String(m.serial) : '');

  const relBox = h('div', { class: 'ps-rels' });
  X.relationLines(info).forEach(l =>
  {
    const row = h('div', { class: 'ps-rel' }, h('i', { class: 'fas ' + l.icon }));
    const sp = h('span', {});
    sp.innerHTML = l.text;           // names inside are already escaped by the tree code
    row.append(sp);
    relBox.append(row);
  });

  const story = String(m.story || '').trim();
  const storyBox = story
    ? h('section', { class: 'ps-section' }, h('h3', {}, 'Life story'), ...story.split(/\n{2,}/).map(par => h('p', { class: 'ps-story' }, par)))
    : null;
  const notesBox = m.notes ? h('section', { class: 'ps-section' }, h('h3', {}, 'Notes'), h('p', { class: 'ps-story' }, m.notes)) : null;

  const grid = photos.length
    ? h('section', { class: 'ps-section' }, h('h3', {}, `Pictures (${photos.length})`),
      h('div', { class: 'ps-grid' }, ...photos.map((id, i) => h('button', { type: 'button', class: 'ps-pic', 'aria-label': 'Open picture ' + (i + 1), onclick: () => X.openPhotoViewer(photos, i) },
        h('img', { 'data-picture': id, alt: '', loading: 'lazy' })))))
    : null;

  const shareBtn = h('button', { type: 'button', class: 'ps-btn' }, h('i', { class: 'fas fa-share-nodes' }), ' Share');
  shareBtn.onclick = () => sharePerson(m, shareBtn);
  const treeBtn = h('button', { type: 'button', class: 'ps-btn' }, h('i', { class: 'fas fa-sitemap' }), ' Show in tree');
  treeBtn.onclick = () => { o.close(); X.setView('tree'); X.navigate(path); };
  const actions = [treeBtn, shareBtn];
  if (X.isReader())
  {
    const sg = h('button', { type: 'button', class: 'ps-btn' }, h('i', { class: 'fas fa-pen' }), ' Suggest a correction');
    sg.onclick = () => openSuggest(m);
    actions.push(sg);
  }

  const body = h('div', { class: 'ps' },
    h('div', { class: 'ps-head' }, avatar,
      h('div', { class: 'ps-id' }, h('h2', {}, m.name || 'Unnamed'), m.alternateName ? h('small', {}, '(' + m.alternateName + ')') : null,
        h('div', { class: 'ps-tags' }, ...tags))),
    h('div', { class: 'ps-actions' }, ...actions),
    facts.length ? h('div', { class: 'ps-facts' }, ...facts) : null,
    relBox.children.length ? h('section', { class: 'ps-section' }, h('h3', {}, 'Family'), relBox) : null,
    storyBox, notesBox, grid);
  const o = overlay('Profile', body);
  o.box.classList.add('ps-overlay');
  hydratePictures(body);
  window.__personPath = path;
  return o;
}

// ===================================================================================================
// 3. Suggest a correction (visitors) -> inbox (admins)
// ===================================================================================================
const SUGGEST_LABELS = {
  name: 'Name', alternateName: 'Other name', dob: 'Date of birth (YYYY-MM-DD)', dod: 'Date of death (YYYY-MM-DD)',
  religion: 'Religion', phone: 'Phone', email: 'Email', address: 'Place / address', notes: 'Notes', story: 'Life story', other: 'Something else'
};

export function openSuggest(m)
{
  const msg = status();
  const field = h('select', { class: 'auth-input' }, ...Object.entries(SUGGEST_LABELS).map(([k, v]) => h('option', { value: k }, v)));
  const value = h('textarea', { class: 'auth-input', rows: 4, maxlength: 3000, placeholder: 'What should it say?' });
  const note = h('input', { class: 'auth-input', type: 'text', maxlength: 300, placeholder: 'Why? (optional)' });
  const from = h('input', { class: 'auth-input', type: 'text', maxlength: 60, placeholder: 'Your name (optional)' });
  const form = h('form', { class: 'auth-form' },
    h('p', { class: 'auth-hint' }, `You are suggesting a change for ${m.name || 'this person'}. An admin will look at it before anything changes.`),
    field, value, note, from, h('button', { class: 'auth-btn', type: 'submit' }, 'Send suggestion'), msg);
  const o = overlay('Suggest a correction', form);
  form.addEventListener('submit', async (e) =>
  {
    e.preventDefault();
    try
    {
      const res = await serverFetch(`/public/family/${encodeURIComponent(currentFamily())}/suggestions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serial: m.serial, field: field.value, value: value.value, note: note.value, from: from.value })
      }, { auth: false });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'server answered ' + res.status);
      say(msg, out.message || 'Thank you', false);
      setTimeout(o.close, 1600);
    }
    catch (err) { say(msg, err.message); }
  });
}

// ---- admin side: inbox + history --------------------------------------------------------------
const canManage = () => ['admin', 'root'].includes(getSession()?.role);

export async function refreshInboxBadge()
{
  const btn = document.getElementById('acctBtn');
  if (!btn) return;
  btn.querySelector('.inbox-badge')?.remove();
  if (!canManage() || !currentFamily()) return;
  try
  {
    const list = await api(`/family/${encodeURIComponent(currentFamily())}/suggestions`);
    if (list.length) btn.append(h('span', { class: 'inbox-badge', title: list.length + ' suggestions waiting' }, String(list.length)));
  }
  catch (e) { /* not an admin of this family, or offline */ }
}

const when = (t) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function openManage()
{
  if (!canManage()) return;
  const fam = encodeURIComponent(currentFamily());
  const msg = status();
  const list = h('div', { class: 'mg-list' });
  const tabs = h('div', { class: 'mg-tabs' });
  const body = h('div', { class: 'auth-form acct' }, tabs, list, msg);
  const o = overlay('Suggestions & history', body);
  let tab = 'inbox';

  const draw = async () =>
  {
    tabs.replaceChildren(
      h('button', { type: 'button', class: 'mg-tab' + (tab === 'inbox' ? ' on' : ''), onclick: () => { tab = 'inbox'; draw(); } }, 'Suggestions'),
      h('button', { type: 'button', class: 'mg-tab' + (tab === 'history' ? ' on' : ''), onclick: () => { tab = 'history'; draw(); } }, 'History'));
    list.replaceChildren(h('p', { class: 'auth-hint' }, 'Loading…'));
    msg.textContent = '';
    try
    {
      if (tab === 'inbox')
      {
        const items = await api(`/family/${fam}/suggestions`);
        if (!items.length) { list.replaceChildren(h('p', { class: 'auth-hint' }, 'No suggestions waiting.')); return; }
        list.replaceChildren(...items.map(s =>
        {
          const act = async (what) =>
          {
            try
            {
              const r = await api(`/family/${fam}/suggestions/${s.id}/${what}`, 'POST', {});
              if (what === 'approve' && r.applied) { say(msg, 'Applied. Reloading…', false); setTimeout(() => location.reload(), 700); }
              else { say(msg, r.message, false); draw(); refreshInboxBadge(); }
            }
            catch (err) { say(msg, err.message); }
          };
          return h('div', { class: 'mg-card' },
            h('div', { class: 'mg-title' }, h('strong', {}, s.person || '#' + s.serial), h('span', { class: 'mg-field' }, SUGGEST_LABELS[s.field] || s.field)),
            h('p', { class: 'mg-value' }, s.value),
            s.note ? h('small', {}, 'Why: ' + s.note) : null,
            h('small', {}, `${s.from || 'Someone'} · ${when(s.at)}`),
            h('div', { class: 'mg-btns' },
              h('button', { type: 'button', class: 'ps-btn ok', onclick: () => act('approve') }, s.field === 'other' ? 'Done' : 'Apply'),
              h('button', { type: 'button', class: 'ps-btn', onclick: () => act('reject') }, 'Dismiss')));
        }));
      }
      else
      {
        const items = await api(`/family/${fam}/history`);
        if (!items.length) { list.replaceChildren(h('p', { class: 'auth-hint' }, 'Nothing saved yet. Each save keeps the version before it.')); return; }
        list.replaceChildren(...items.map(v => h('div', { class: 'mg-card' },
          h('div', { class: 'mg-title' }, h('strong', {}, when(v.at)), h('span', { class: 'mg-field' }, pluralize(v.members, 'person') + ' in this version')),
          h('p', { class: 'mg-value' }, 'Then changed: ' + v.summary),
          h('small', {}, 'Changed by ' + v.by + (v.role ? ' (' + v.role + ')' : '')),
          h('div', { class: 'mg-btns' },
            h('button', { type: 'button', class: 'ps-btn', onclick: async (e) =>
            {
              const b = e.currentTarget;
              if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to restore'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Restore this version'; }, 3000); return; }
              try { await api(`/family/${fam}/history/${v.id}/restore`, 'POST', {}); say(msg, 'Restored. Reloading…', false); setTimeout(() => location.reload(), 700); }
              catch (err) { say(msg, err.message); }
            } }, 'Restore this version')))));
      }
    }
    catch (err) { list.replaceChildren(); say(msg, err.message); }
  };
  draw();
  return o;
}

// ===================================================================================================
// 4. Overview view: Upcoming | Statistics | Timeline
// ===================================================================================================
let overviewTab = 'upcoming';
let timelineKind = 'all';

export function renderOverview()
{
  const el = document.getElementById('overviewContent');
  if (!el || !X) return;
  const tabs = [['upcoming', 'calendar-day', 'Upcoming'], ['stats', 'chart-column', 'Statistics'], ['timeline', 'timeline', 'Timeline']];
  el.replaceChildren(
    h('div', { class: 'ov-tabs', role: 'tablist' }, ...tabs.map(([k, ic, label]) =>
      h('button', { type: 'button', role: 'tab', class: 'ov-tab' + (overviewTab === k ? ' on' : ''), 'aria-selected': overviewTab === k ? 'true' : 'false',
        onclick: () => { overviewTab = k; renderOverview(); } }, h('i', { class: 'fas fa-' + ic }), ' ', label))),
    overviewTab === 'upcoming' ? upcomingPane() : overviewTab === 'stats' ? statsPane() : timelinePane());
  el.onclick = (e) =>
  {
    const row = e.target.closest('[data-open]');
    if (row) openPerson(row.dataset.open);
  };
}

const personRow = (cls, path, ...kids) => h('button', { type: 'button', class: cls, 'data-open': path }, ...kids);

function upcomingPane()
{
  const today = startOfToday();
  const items = [];
  for (const m of X.members())
  {
    const p = X.person(m.path);
    if (!p) continue;
    const b = parseDate(p.dob);
    if (b && !isGone(p))
    {
      const at = nextOccurrence(b, today);
      if (at) items.push({ at, days: daysBetween(today, at), icon: 'cake-candles', title: p.name || 'Unnamed', sub: `turns ${at.getFullYear() - b.y}`, path: m.path });
    }
    const a = parseDate(p.anniversary);
    if (a && !isGone(p))
    {
      const owner = m.ownerName;
      const at = nextOccurrence(a, today);
      if (at) items.push({ at, days: daysBetween(today, at), icon: 'ring', title: owner ? `${p.name || 'Unnamed'} & ${owner}` : (p.name || 'Unnamed'), sub: `${ordinal(at.getFullYear() - a.y)} anniversary`, path: m.path });
    }
  }
  items.sort((x, y) => x.days - y.days);
  const shown = items.filter(i => i.days <= 90);
  if (!shown.length)
    return h('div', { class: 'ov-empty' }, h('i', { class: 'fas fa-calendar-day' }), h('strong', {}, 'Nothing in the next 90 days'),
      h('span', {}, items.length ? `The next one is ${items[0].title}, ${items[0].sub}, on ${items[0].at.getDate()} ${MONTHS[items[0].at.getMonth()]}.` : 'Add dates of birth (and wedding anniversaries) to people to see them here.'));
  const groups = [['Today', i => i.days === 0], ['This week', i => i.days > 0 && i.days <= 7], ['This month', i => i.days > 7 && i.days <= 31], ['Later', i => i.days > 31]];
  const out = h('div', { class: 'ov-pane' });
  for (const [label, test] of groups)
  {
    const g = shown.filter(test);
    if (!g.length) continue;
    out.append(h('h3', { class: 'ov-h' }, label),
      ...g.map(i => personRow('ov-row', i.path,
        h('span', { class: 'ov-date' }, h('b', {}, String(i.at.getDate())), h('small', {}, MONTHS[i.at.getMonth()])),
        h('span', { class: 'ov-main' }, h('strong', {}, i.title), h('small', {}, h('i', { class: 'fas fa-' + i.icon }), ' ', i.sub)),
        h('span', { class: 'ov-when' }, i.days === 0 ? 'Today' : i.days === 1 ? 'Tomorrow' : `in ${i.days} days`))));
  }
  return out;
}

function statsPane()
{
  const ms = X.members();
  const rows = ms.map(m => ({ m, p: X.person(m.path) })).filter(r => r.p);
  const total = rows.length;
  if (!total) return h('div', { class: 'ov-empty' }, h('strong', {}, 'No people yet'));
  const gone = rows.filter(r => isGone(r.p));
  const alive = total - gone.length;

  const byGen = new Map();
  rows.forEach(r => byGen.set(r.m.generation, (byGen.get(r.m.generation) || 0) + 1));
  const gens = [...byGen.entries()].sort((a, b) => a[0] - b[0]);
  const maxGen = Math.max(...gens.map(g => g[1]));

  const withAge = rows.map(r => ({ ...r, age: X.ageOf(r.p) })).filter(r => r.age != null);
  const livingAged = withAge.filter(r => !isGone(r.p)).sort((a, b) => b.age - a.age);
  const lifespans = withAge.filter(r => isGone(r.p) && parseDate(r.p.dob) && parseDate(r.p.dod));
  const longest = [...lifespans].sort((a, b) => b.age - a.age)[0];
  const avgLife = lifespans.length ? Math.round(lifespans.reduce((s, r) => s + r.age, 0) / lifespans.length) : null;

  const parents = rows.filter(r => r.m.childrenCount > 0);
  const avgKids = parents.length ? (parents.reduce((s, r) => s + r.m.childrenCount, 0) / parents.length).toFixed(1) : null;

  const nameCount = new Map();
  rows.forEach(r => { const n = firstWord(r.p.name).toLowerCase(); if (n.length > 1) nameCount.set(n, (nameCount.get(n) || 0) + 1); });
  const topNames = [...nameCount.entries()].filter(e => e[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 6);

  const relCount = new Map();
  rows.forEach(r => { const k = (r.p.religion || '').trim(); if (k) relCount.set(k, (relCount.get(k) || 0) + 1); });
  const rels = [...relCount.entries()].sort((a, b) => b[1] - a[1]);

  const withPhotos = rows.filter(r => r.p.image || (Array.isArray(r.p.photos) && r.p.photos.length)).length;
  const withStory = rows.filter(r => String(r.p.story || '').trim()).length;
  const male = rows.filter(r => r.m.gender === 'Male').length;
  const female = rows.filter(r => r.m.gender === 'Female').length;

  const tile = (icon, value, label, path) => (path ? personRow : (c, p, ...k) => h('div', { class: c }, ...k))('ov-tile', path,
    h('i', { class: 'fas fa-' + icon }), h('b', {}, String(value)), h('small', {}, label));
  const bar = (label, n, max, suffix = '') => h('div', { class: 'ov-bar' }, h('span', { class: 'ov-bar-l' }, label),
    h('span', { class: 'ov-bar-t' }, h('span', { class: 'ov-bar-f', style: `width:${Math.max(4, n / max * 100)}%` })), h('span', { class: 'ov-bar-n' }, n + suffix));

  return h('div', { class: 'ov-pane' },
    h('div', { class: 'ov-tiles' },
      tile('users', total, 'people'),
      tile('layer-group', gens.length, 'generations'),
      tile('seedling', alive, 'living'),
      tile('dove', gone.length, 'passed away'),
      tile('mars-and-venus', `${male}/${female}`, 'male / female'),
      avgKids ? tile('baby', avgKids, 'children per parent') : null,
      avgLife != null ? tile('hourglass-half', avgLife, 'average lifespan (years)') : null,
      tile('images', withPhotos, 'with pictures'),
      tile('book-open', withStory, 'with a life story')),
    livingAged.length ? h('section', { class: 'ov-card' }, h('h3', {}, 'Eldest and youngest living'),
      personRow('ov-row', livingAged[0].m.path, h('span', { class: 'ov-ico' }, h('i', { class: 'fas fa-crown' })), h('span', { class: 'ov-main' }, h('strong', {}, livingAged[0].p.name || 'Unnamed'), h('small', {}, `Eldest living, ${livingAged[0].age}`))),
      livingAged.length > 1 ? personRow('ov-row', livingAged[livingAged.length - 1].m.path, h('span', { class: 'ov-ico' }, h('i', { class: 'fas fa-baby' })), h('span', { class: 'ov-main' }, h('strong', {}, livingAged[livingAged.length - 1].p.name || 'Unnamed'), h('small', {}, `Youngest, ${livingAged[livingAged.length - 1].age}`))) : null,
      longest ? personRow('ov-row', longest.m.path, h('span', { class: 'ov-ico' }, h('i', { class: 'fas fa-hourglass-end' })), h('span', { class: 'ov-main' }, h('strong', {}, longest.p.name || 'Unnamed'), h('small', {}, `Longest life, ${longest.age} years`))) : null) : null,
    h('section', { class: 'ov-card' }, h('h3', {}, 'People per generation'), ...gens.map(([g, n]) => bar('Gen ' + g, n, maxGen))),
    rels.length ? h('section', { class: 'ov-card' }, h('h3', {}, 'Religion'), ...rels.slice(0, 6).map(([k, n]) => bar(k, n, rels[0][1]))) : null,
    topNames.length ? h('section', { class: 'ov-card' }, h('h3', {}, 'Most common first names'), ...topNames.map(([k, n]) => bar(k.charAt(0).toUpperCase() + k.slice(1), n, topNames[0][1]))) : null);
}

function timelinePane()
{
  const ev = [];
  for (const m of X.members())
  {
    const p = X.person(m.path);
    if (!p) continue;
    const b = parseDate(p.dob), d = parseDate(p.dod), a = parseDate(p.anniversary);
    if (b) ev.push({ k: 'birth', t: Date.UTC(b.y, b.m - 1, b.d), date: b, icon: 'cake-candles', text: `${p.name || 'Unnamed'} was born`, path: m.path });
    if (d) ev.push({ k: 'death', t: Date.UTC(d.y, d.m - 1, d.d), date: d, icon: 'dove', text: `${p.name || 'Unnamed'} passed away${b ? `, aged ${X.ageOf(p)}` : ''}`, path: m.path });
    if (a) ev.push({ k: 'marriage', t: Date.UTC(a.y, a.m - 1, a.d), date: a, icon: 'ring', text: m.ownerName ? `${m.ownerName} and ${p.name || 'Unnamed'} married` : `${p.name || 'Unnamed'} married`, path: m.path });
  }
  const kinds = [['all', 'All'], ['birth', 'Births'], ['death', 'Deaths'], ['marriage', 'Marriages']];
  const chips = h('div', { class: 'ov-chips' }, ...kinds.map(([k, l]) => h('button', { type: 'button', class: 'ov-chip' + (timelineKind === k ? ' on' : ''), onclick: () => { timelineKind = k; renderOverview(); } }, l)));
  const list = ev.filter(e => timelineKind === 'all' || e.k === timelineKind).sort((a, b) => a.t - b.t);
  if (!list.length) return h('div', { class: 'ov-pane' }, chips, h('div', { class: 'ov-empty' }, h('i', { class: 'fas fa-timeline' }), h('strong', {}, 'No dated events'), h('span', {}, 'Dates of birth, death and wedding anniversaries will appear here.')));
  const out = h('div', { class: 'ov-pane' }, chips);
  let decade = null;
  const MAX = 600;
  list.slice(0, MAX).forEach(e =>
  {
    const dec = Math.floor(e.date.y / 10) * 10;
    if (dec !== decade) { decade = dec; out.append(h('h3', { class: 'ov-h ov-decade' }, `${dec}s`)); }
    out.append(personRow('ov-row tl ' + e.k, e.path,
      h('span', { class: 'ov-ico' }, h('i', { class: 'fas fa-' + e.icon })),
      h('span', { class: 'ov-main' }, h('strong', {}, e.text), h('small', {}, fmt(e.date)))));
  });
  if (list.length > MAX) out.append(h('p', { class: 'auth-hint' }, `Showing the first ${MAX} of ${list.length} events. Use the filters to narrow it down.`));
  return out;
}
