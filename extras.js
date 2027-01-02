import { reload } from './back.js';
import { keeper } from './controls.js';
// Extra features that sit beside the tree: person sheet (profile, story, photos, share), the Overview
// view (upcoming dates, statistics, timeline), suggestions from visitors, and the admin inbox with
// version history. script.js hands this module what it needs through initExtras().
import { serverFetch, currentFamily, getSession, h, overlay, say, status, api } from './session.js';
import { hydratePictures, isPictureId, uploadPicture } from './photos.js';
import { readLocal, writeLocal, applySettings, effective, familySettings, featureOn, formatYMD, LOCAL_DEFAULTS } from './settings.js';

let X = null;
export function initExtras(hooks)
{
  X = hooks;
  refreshInboxBadge();
  markNewDot();
}

// ---- small helpers ---------------------------------------------------------------------------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parseDate = (s) =>
{
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
};
const fmt = (p) => formatYMD(p);
const startOfToday = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
const firstWord = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const isGone = (m) => !!(m && ((m.dod && String(m.dod).trim()) || String(m.status || '').toLowerCase() === 'deceased'));
/** The phone number with Call and WhatsApp buttons. A 10-digit number is taken as an Indian mobile (+91). */
function phoneRow(phone)
{
  const raw = String(phone || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!raw) return null;
  const box = h('span', { class: 'ps-phone' }, h('span', {}, raw));
  if (digits.length >= 7)
  {
    const intl = digits.length === 10 ? '91' + digits : digits.replace(/^00/, '').replace(/^0(?=\d{10}$)/, '91');
    box.append(
      h('a', { class: 'ps-call', href: 'tel:+' + intl, 'aria-label': 'Call' }, h('i', { class: 'fas fa-phone' }), ' Call'),
      h('a', { class: 'ps-call wa', href: 'https://wa.me/' + intl, target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp' }, h('i', { class: 'fab fa-whatsapp' }), ' WhatsApp'));
  }
  return box;
}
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

export const sharePerson = (m, btn) => shareUrl(shareLink(m.serial), (m.name || 'Family member') + ' · family tree', btn);

/** Opens sign-in with the family and name filled in. The PIN is never part of the link. */
export function inviteLink(name)
{
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('family', currentFamily() || '');
  u.searchParams.set('name', name);
  u.searchParams.set('signin', '1');
  return u.toString();
}

/** The phone's share sheet, else copy to the clipboard. */
async function shareUrl(url, title, btn)
{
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
  const toMe = X.relationTerm(path);
  if (toMe) tags.unshift(h('span', { class: 'result-tag me' }, toMe.self ? 'You' : 'Your ' + toMe.term));

  const facts = [];
  const fact = (icon, label, value) => value ? facts.push(h('div', { class: 'ps-fact' }, h('i', { class: 'fas fa-' + icon }), h('span', { class: 'ps-fact-l' }, label), h('span', { class: 'ps-fact-v' }, value))) : 0;
  fact('cake-candles', 'Born', fmt(born) + (age != null && !gone ? ` (age ${age})` : ''));
  fact('dove', 'Died', fmt(died) + (age != null && gone ? ` (aged ${age})` : ''));
  fact('ring', 'Anniversary', fmt(parseDate(m.anniversary)));
  fact('phone', 'Phone', phoneRow(m.phone));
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
  const meNow = X.me();
  const isMe = !!meNow && meNow.serial === m.serial;
  const meBtn = h('button', { type: 'button', class: 'ps-btn' + (isMe ? '' : ' ok') }, h('i', { class: 'fas fa-' + (isMe ? 'user-xmark' : 'user-check') }), isMe ? ' Not me' : ' This is me');
  meBtn.onclick = () => { X.setMe(isMe ? null : m.serial); o.close(); openPerson(path); };
  const cmpBtn = h('button', { type: 'button', class: 'ps-btn' }, h('i', { class: 'fas fa-code-compare' }), ' Compare');
  cmpBtn.onclick = () => openCompare(path);
  const actions = [treeBtn, cmpBtn, shareBtn, meBtn];
  if (X.canEditPerson(m))
  {
    const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
    const add = h('button', { type: 'button', class: 'ps-btn' }, h('i', { class: 'fas fa-camera' }), ' Add pictures');
    add.onclick = () => file.click();
    file.onchange = async () =>
    {
      const files = [...file.files];
      if (!files.length) return;
      add.disabled = true;
      const ids = [];
      try
      {
        for (let i = 0; i < files.length; i++)
        {
          add.textContent = `Uploading ${i + 1} of ${files.length}…`;
          ids.push(await uploadPicture(files[i]));
        }
        const have = Array.isArray(m.photos) ? m.photos : [];
        m.photos = [...new Set([...have, ...ids])];
        if (!m.image) m.image = ids[0];
        X.changed();
        o.close();
        openPerson(path);
      }
      catch (err) { add.disabled = false; add.textContent = err.message || 'Upload failed'; }
    };
    actions.push(add, file);
    const link = h('button', { type: 'button', class: 'ps-btn' }, h('i', { class: 'fas fa-people-arrows' }), ' Link a relative');
    link.onclick = () => { o.close(); window.openLinkModal?.(path); };
    actions.push(link);
  }
  if (X.isReader() && featureOn('suggest'))
  {
    const sg = h('button', { type: 'button', class: 'ps-btn' }, h('i', { class: 'fas fa-pen' }), ' Suggest fix');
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
    lineageSection(path), storyBox, notesBox, grid, loginSection(m));
  const o = overlay('Profile', body);
  o.box.classList.add('ps-overlay');
  hydratePictures(body);
  window.__personPath = path;
  return o;
}

/** Admin and root: the logins that are this person, to add, change or link from their profile. */
function loginSection(m)
{
  if (!canManage() || m.serial == null) return null;
  const box = h('section', { class: 'ps-section', hidden: true });
  const msg = status();
  const show = (...kids) => box.replaceChildren(h('h3', {}, 'Login'), ...kids, msg);
  const draw = async () =>
  {
    const users = await api(usersUrl());
    const mine = users.filter(u => u.person === m.serial);
    // another person's login is not offered: moving it is done by editing it
    const free = users.filter(u => u.person == null && mayChange(u));
    const edit = (u) => show(userForm(u, { person: m, done: draw }));
    const link = free.length ? selectRow('Link existing', null, [['', 'None'], ...free.map(u => [u.id, `${u.label} · ${ROLE_NAMES[u.role]}`])], '', async (id) =>
    {
      if (!id) return;
      try { await api(usersUrl(id), 'PATCH', { person: m.serial }); await draw(); }
      catch (e) { say(msg, e.message); }
    }) : null;
    msg.textContent = '';
    show(...mine.map(u => userRow(u, '', edit)),
      h('button', { type: 'button', class: 'auth-btn usr-add', onclick: () => edit(null) }, h('i', { class: 'fas fa-plus' }), ' Add login'), ...(link ? [link] : []));
    box.hidden = false;
  };
  draw().catch(() => { /* offline: nothing to manage with */ });
  return box;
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
  const o = overlay('Suggest fix', form, { leave: keeper(form) });
  form.addEventListener('submit', async (e) =>
  {
    e.preventDefault();
    try
    {
      const res = await serverFetch(`/public/family/${encodeURIComponent(currentFamily())}/suggestions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serial: m.serial, field: field.value, value: value.value, note: note.value, from: from.value })
      });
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
    if (list.length) btn.append(h('span', { class: 'inbox-badge', title: list.length + ' waiting' }, String(list.length)));
  }
  catch (e) { /* not an admin of this family, or offline */ }
}

const when = (t) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function openManage()
{
  if (!seesChanges()) return;
  const fam = encodeURIComponent(currentFamily());
  const msg = status();
  const list = h('div', { class: 'mg-list' });
  const tabs = h('div', { class: 'mg-tabs' });
  const body = h('div', { class: 'auth-form acct' }, tabs, list, msg);
  // a writer has no inbox: only the history of their own changes
  const inbox = canManage();
  const o = overlay(inbox ? 'Suggestions & history' : 'History', body);
  let tab = inbox ? 'inbox' : 'history';
  tabs.hidden = !inbox;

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
              if (what === 'approve' && r.applied) { say(msg, 'Applied. Reloading…', false); setTimeout(() => reload(), 700); }
              else { say(msg, r.message, false); draw(); refreshInboxBadge(); }
            }
            catch (err) { say(msg, err.message); }
          };
          return h('div', { class: 'mg-card' },
            h('div', { class: 'mg-title' }, h('strong', {}, s.person || '#' + s.serial), h('span', { class: 'mg-field' }, SUGGEST_LABELS[s.field] || (s.kind === 'delete' ? 'Delete' : 'Unlink'))),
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
          // an older server sends only the one-line summary
          v.changes?.length ? h('ul', { class: 'mg-changes' }, v.changes.map(changeRow)) : h('p', { class: 'mg-value' }, v.summary),
          h('small', {}, 'Changed by ' + v.by + (v.role ? ' (' + v.role + ')' : '')),
          !inbox ? null : h('div', { class: 'mg-btns' },
            h('button', { type: 'button', class: 'ps-btn', onclick: async (e) =>
            {
              const b = e.currentTarget;
              if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to restore'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Restore this version'; }, 3000); return; }
              try { await api(`/family/${fam}/history/${v.id}/restore`, 'POST', {}); say(msg, 'Restored. Reloading…', false); setTimeout(() => reload(), 700); }
              catch (err) { say(msg, err.message); }
            } }, 'Restore this version')))));
      }
    }
    catch (err) { list.replaceChildren(); say(msg, err.message); }
  };
  draw();
  return o;
}

const valueText = (v) => (v === undefined || v === null || v === '' ? 'Empty' : typeof v === 'object' ? Object.values(v).join(', ') : String(v));
const CHANGE_LABELS = { gender: 'Gender', status: 'Status', maritalStatus: 'Marital status', anniversary: 'Anniversary', dob: 'Born', dod: 'Died', image: 'Picture', photos: 'Pictures', links: 'Links', coParent: 'Other parent', familyName: 'Family name', tagline: 'Tagline', settings: 'Settings', mark: 'Privacy' };

function changeRow(c)
{
  const label = c.field ? CHANGE_LABELS[c.field] || SUGGEST_LABELS[c.field] || c.field : c.what;
  return h('li', {}, h('strong', {}, c.name), ` · ${label}`, 'from' in c ? `: ${valueText(c.from)} → ${valueText(c.to)}` : '');
}

/** Changes that clashed with somebody else's: both values are shown and nothing goes until one is picked. */
export function openConflicts({ list, resolve })
{
  const box = h('div', { class: 'mg-list' });
  const o = overlay('Choose version', h('div', { class: 'auth-form acct' }, box));
  const typed = (op) => op.op === 'add' ? op.person.name : op.set ? Object.entries(op.set).map(([k, v]) => `${k}: ${valueText(v)}`).join('\n') : op.op === 'doc' || op.op === 'event' ? valueText(op.value) : op.op;
  const draw = () =>
  {
    const items = list();
    if (!items.length) { o.close(); return; }
    box.replaceChildren(...items.map(c =>
    {
      const act = (mine) => { resolve(c.cid, mine); draw(); };
      const btn = (label, fn, ok) => h('button', { type: 'button', class: 'ps-btn' + (ok ? ' ok' : ''), onclick: fn }, label);
      const op = c.op || {};
      const mineValue = op.op === 'edit' ? op.set?.[c.field] : op.value;
      const mine = c.kind === 'field' ? valueText(mineValue) : c.kind === 'changed' ? 'Delete' : (c.ops || [op]).map(typed).join('\n');
      const field = (c.field || '').split('.').pop();
      const about = c.kind === 'field' ? field : c.kind === 'changed' ? 'changed meanwhile' : c.kind === 'gone' ? 'was deleted' : c.reason;
      return h('div', { class: 'mg-card' },
        h('div', { class: 'mg-title' }, h('strong', {}, c.name || field || 'Not saved'), h('span', { class: 'mg-field' }, about)),
        h('p', { class: 'mg-value' }, 'Yours: ' + mine),
        c.kind === 'field' ? h('p', { class: 'mg-value' }, 'Theirs: ' + valueText(c.theirs)) : null,
        h('div', { class: 'mg-btns' }, ...(c.kind === 'field' ? [btn('Keep mine', () => act(true), true), btn('Keep theirs', () => act(false))]
          : c.kind === 'changed' ? [btn('Delete', () => act(true)), btn('Keep', () => act(false), true)]
            : [btn('Copy', () => navigator.clipboard?.writeText(mine), true), btn('Discard', () => act(false))])));
    }));
  };
  draw();
}

// ===================================================================================================
// 4. Overview view: Upcoming | Statistics | Timeline
// ===================================================================================================
let overviewTab = 'upcoming';
let timelineKind = 'all';

/** Readers and visitors see no changes at all. */
const seesChanges = () => ['writer', 'admin', 'root'].includes(getSession()?.role);

export function renderOverview()
{
  const el = document.getElementById('overviewContent');
  if (!el || !X) return;
  const tabs = [['upcoming', 'calendar-day', 'Upcoming'], ['events', 'champagne-glasses', 'Events'], ['stats', 'chart-column', 'Stats'], ['timeline', 'timeline', 'Timeline'], ['news', 'bell', 'New']]
    .filter(([k]) => k === 'upcoming' || (featureOn(k) && (k !== 'news' || seesChanges())));
  if (!tabs.some(t => t[0] === overviewTab)) overviewTab = 'upcoming';
  el.replaceChildren(
    h('div', { class: 'ov-tabs', role: 'tablist' }, ...tabs.map(([k, ic, label]) =>
      h('button', { type: 'button', role: 'tab', title: label, class: 'ov-tab' + (overviewTab === k ? ' on' : ''), 'aria-selected': overviewTab === k ? 'true' : 'false',
        onclick: () => { overviewTab = k; renderOverview(); } }, h('i', { class: 'fas fa-' + ic }), h('span', { class: 'ov-tab-l' }, ' ' + label)))),
    overviewTab === 'upcoming' ? upcomingPane() : overviewTab === 'events' ? eventsPane() : overviewTab === 'stats' ? statsPane() : overviewTab === 'news' ? newsPane() : timelinePane());
  el.onclick = (e) =>
  {
    const row = e.target.closest('[data-open]');
    if (row && row.dataset.open) openPerson(row.dataset.open);
    const place = e.target.closest('[data-place]');
    if (place) searchFor(place.dataset.place);
    const stat = e.target.closest('[data-filter]');
    if (stat) X.filterBy(stat.dataset.filter, stat.dataset.value);
  };
}

const personRow = (cls, path, ...kids) => h('button', { type: 'button', class: cls, 'data-open': path }, ...kids);

/** Birthdays, anniversaries and events still to come, soonest first. */
function upcomingItems()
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
    const d = parseDate(p.dod);
    if (d)
    {
      const at = nextOccurrence(d, today), n = at && at.getFullYear() - d.y;
      if (n > 0) items.push({ at, days: daysBetween(today, at), icon: 'dove', title: p.name || 'Unnamed', sub: `${ordinal(n)} death anniversary`, path: m.path });
    }
    const a = parseDate(p.anniversary);
    if (a && !isGone(p))
    {
      const owner = m.ownerName;
      const at = nextOccurrence(a, today);
      if (at) items.push({ at, days: daysBetween(today, at), icon: 'ring', title: owner ? `${p.name || 'Unnamed'} & ${owner}` : (p.name || 'Unnamed'), sub: `${ordinal(at.getFullYear() - a.y)} anniversary`, path: m.path });
    }
  }
  for (const ev of featureOn('events') ? getEvents() : [])
  {
    const d = parseDate(ev.date);
    if (!d) continue;
    const at = new Date(d.y, d.m - 1, d.d);
    const days = daysBetween(today, at);
    if (days >= 0) items.push({ at, days, icon: 'champagne-glasses', title: ev.title, sub: [ev.time, ev.place].filter(Boolean).join(' · ') || 'Family event', path: null, event: true });
  }
  return items.sort((x, y) => x.days - y.days);
}

/** A button above the tree when something falls today or this week. */
export function renderSoon()
{
  const chip = document.getElementById('soonChip');
  if (!chip || !X) return;
  const soon = upcomingItems().filter(i => i.days <= 7);
  const today = soon.filter(i => i.days === 0).length;
  chip.hidden = !soon.length;
  chip.replaceChildren(h('i', { class: 'fas fa-calendar-day', 'aria-hidden': 'true' }), ` ${today ? 'Today' : 'This week'}: ${today || soon.length}`);
  chip.onclick = () => { overviewTab = 'upcoming'; X.setView('overview'); };
}

function upcomingPane()
{
  const today = startOfToday();
  const items = upcomingItems();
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
      ...g.map(i => personRow('ov-row', i.path || '',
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

  const placeCount = new Map();
  rows.filter(r => !isGone(r.p)).forEach(r => { const k = placeOf(r.p.address); if (k) placeCount.set(k, (placeCount.get(k) || 0) + 1); });
  const places = [...placeCount.entries()].sort((a, b) => b[1] - a[1]);

  const withPhotos = rows.filter(r => r.p.image || (Array.isArray(r.p.photos) && r.p.photos.length)).length;
  const withStory = rows.filter(r => String(r.p.story || '').trim()).length;
  // gender and marital status: a tap lists those people; a role that is not told a fact gets no card
  const filterCard = (title, field, type, values) =>
  {
    const counts = values.map(v => [v, rows.filter(r => r.m[field] === v).length]).filter(([, n]) => n);
    const max = Math.max(1, ...counts.map(([, n]) => n));
    return counts.length ? h('section', { class: 'ov-card' }, h('h3', {}, title), ...counts.map(([v, n]) =>
      h('button', { type: 'button', class: 'ov-bar ov-bar-btn', 'data-filter': type, 'data-value': v, title: 'Show people' }, h('span', { class: 'ov-bar-l' }, v),
        h('span', { class: 'ov-bar-t' }, h('span', { class: 'ov-bar-f ' + v.toLowerCase(), style: `width:${Math.max(4, n / max * 100)}%` })), h('span', { class: 'ov-bar-n' }, String(n))))) : null;
  };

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
      avgKids ? tile('baby', avgKids, 'children per parent') : null,
      avgLife != null ? tile('hourglass-half', avgLife, 'average lifespan (years)') : null,
      tile('images', withPhotos, 'with pictures'),
      tile('book-open', withStory, 'with a life story')),
    livingAged.length ? h('section', { class: 'ov-card' }, h('h3', {}, 'Eldest and youngest living'),
      personRow('ov-row', livingAged[0].m.path, h('span', { class: 'ov-ico' }, h('i', { class: 'fas fa-crown' })), h('span', { class: 'ov-main' }, h('strong', {}, livingAged[0].p.name || 'Unnamed'), h('small', {}, `Eldest living, ${livingAged[0].age}`))),
      livingAged.length > 1 ? personRow('ov-row', livingAged[livingAged.length - 1].m.path, h('span', { class: 'ov-ico' }, h('i', { class: 'fas fa-baby' })), h('span', { class: 'ov-main' }, h('strong', {}, livingAged[livingAged.length - 1].p.name || 'Unnamed'), h('small', {}, `Youngest, ${livingAged[livingAged.length - 1].age}`))) : null,
      longest ? personRow('ov-row', longest.m.path, h('span', { class: 'ov-ico' }, h('i', { class: 'fas fa-hourglass-end' })), h('span', { class: 'ov-main' }, h('strong', {}, longest.p.name || 'Unnamed'), h('small', {}, `Longest life, ${longest.age} years`))) : null) : null,
    filterCard('Gender', 'gender', 'gender', ['Male', 'Female']),
    filterCard('Marital status', 'maritalStatus', 'marital', ['Married', 'Single', 'Widowed', 'Divorced', 'Separated']),
    h('section', { class: 'ov-card' }, h('h3', {}, 'People per generation'), ...gens.map(([g, n]) => bar('Gen ' + g, n, maxGen))),
    rels.length ? h('section', { class: 'ov-card' }, h('h3', {}, 'Religion'), ...rels.slice(0, 6).map(([k, n]) => bar(k, n, rels[0][1]))) : null,
    places.length ? h('section', { class: 'ov-card' }, h('h3', {}, 'Where the family lives'), ...places.slice(0, 8).map(([k, n]) =>
      h('button', { type: 'button', class: 'ov-bar ov-bar-btn', 'data-place': k, title: 'Show people' }, h('span', { class: 'ov-bar-l' }, k),
        h('span', { class: 'ov-bar-t' }, h('span', { class: 'ov-bar-f', style: `width:${Math.max(4, n / places[0][1] * 100)}%` })), h('span', { class: 'ov-bar-n' }, String(n))))) : null,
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
  if (!list.length) return h('div', { class: 'ov-pane' }, chips, h('div', { class: 'ov-empty' }, h('i', { class: 'fas fa-timeline' }), h('strong', {}, 'No dated events')));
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


// ===================================================================================================
// 5. Places: no map (that would mean sending addresses to an outside service), just counts per place
// ===================================================================================================
/** The town out of an address: the part before the last comma ("Street, Hubli, Karnataka" gives "Hubli"). */
function placeOf(addr)
{
  const parts = String(addr || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean);
  if (!parts.length) return '';
  return parts.length === 1 ? parts[0] : parts[parts.length - 2];
}

/** Opens the search panel with some text in it. */
export function searchFor(text)
{
  const panel = document.getElementById('filterPanel');
  if (panel?.hidden) document.getElementById('searchToggleBtn')?.click();
  const input = document.getElementById('searchInput');
  if (!input) return;
  input.value = text;
  input.dispatchEvent(new Event('input'));
  panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ===================================================================================================
// 6. Family events (stored in the tree file as `events`, so history and backups cover them)
// ===================================================================================================
const getEvents = () => (X && X.doc() && Array.isArray(X.doc().events)) ? X.doc().events : [];
const canEditEvents = () => ['admin', 'root'].includes(getSession()?.role);

function eventsPane()
{
  const today = startOfToday();
  const list = getEvents().map(ev => ({ ev, d: parseDate(ev.date) })).filter(x => x.d)
    .map(x => ({ ...x, at: new Date(x.d.y, x.d.m - 1, x.d.d) }));
  const coming = list.filter(x => x.at >= today).sort((a, b) => a.at - b.at);
  const past = list.filter(x => x.at < today).sort((a, b) => b.at - a.at).slice(0, 12);
  const card = ({ ev, at }) =>
  {
    const days = daysBetween(today, at);
    return h('div', { class: 'ov-event' },
      h('span', { class: 'ov-date' }, h('b', {}, String(at.getDate())), h('small', {}, MONTHS[at.getMonth()] + ' ' + String(at.getFullYear()).slice(2))),
      h('div', { class: 'ov-main' },
        h('strong', {}, ev.title),
        h('small', {}, [ev.time, ev.place].filter(Boolean).join(' · ') || ' '),
        ev.notes ? h('p', { class: 'ov-note' }, ev.notes) : null,
        ev.going ? h('small', { class: 'ov-going' }, h('i', { class: 'fas fa-user-check' }), ' Coming: ' + ev.going) : null),
      h('div', { class: 'ov-side' },
        h('span', { class: 'ov-when' }, days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days > 0 ? `in ${days} days` : ''),
        canEditEvents() ? h('span', { class: 'ov-edit' },
          h('button', { type: 'button', class: 'acct-icon-btn', 'aria-label': 'Edit event', onclick: () => openEventForm(ev) }, h('i', { class: 'fas fa-pen' })),
          h('button', { type: 'button', class: 'acct-icon-btn', 'aria-label': 'Delete event', onclick: (e) =>
          {
            const b = e.currentTarget;
            if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.classList.add('sure'); setTimeout(() => { b.dataset.sure = ''; b.classList.remove('sure'); }, 2500); return; }
            X.doc().events = getEvents().filter(x => x.id !== ev.id);
            X.save(); renderOverview();
          } }, h('i', { class: 'fas fa-trash' }))) : null));
  };
  return h('div', { class: 'ov-pane' },
    canEditEvents() ? h('button', { type: 'button', class: 'ps-btn ok ov-add', onclick: () => openEventForm(null) }, h('i', { class: 'fas fa-plus' }), ' Add an event') : null,
    coming.length ? h('h3', { class: 'ov-h' }, 'Coming up') : null, ...coming.map(card),
    past.length ? h('h3', { class: 'ov-h' }, 'Earlier') : null, ...past.map(card),
    !coming.length && !past.length ? h('div', { class: 'ov-empty' }, h('i', { class: 'fas fa-champagne-glasses' }), h('strong', {}, 'No events yet')) : null);
}

function openEventForm(ev)
{
  const msg = status();
  const f = (props) => h('input', { class: 'auth-input', ...props });
  const title = f({ type: 'text', placeholder: 'Event, e.g. Eid milan', maxlength: 80, required: true, value: ev?.title || '' });
  const date = f({ type: 'date', required: true, value: ev?.date || '' });
  const time = f({ type: 'time', value: ev?.time || '' });
  const place = f({ type: 'text', placeholder: 'Place', maxlength: 120, value: ev?.place || '' });
  const notes = h('textarea', { class: 'auth-input', rows: 3, maxlength: 500, placeholder: 'Notes' }); notes.value = ev?.notes || '';
  const going = f({ type: 'text', placeholder: 'Who is coming (names, comma separated)', maxlength: 300, value: ev?.going || '' });
  const form = h('form', { class: 'auth-form' }, title, h('div', { class: 'ov-two' }, date, time), place, notes, going,
    h('button', { class: 'auth-btn', type: 'submit' }, ev ? 'Save event' : 'Add event'), msg);
  const o = overlay(ev ? 'Edit event' : 'New event', form, { leave: keeper(form) });
  form.addEventListener('submit', (e) =>
  {
    e.preventDefault();
    const rec = { id: ev?.id || Math.random().toString(36).slice(2, 10), title: title.value.trim(), date: date.value, time: time.value, place: place.value.trim(), notes: notes.value.trim(), going: going.value.trim() };
    if (!rec.title || !rec.date) { say(msg, 'A title and a date are needed'); return; }
    const doc = X.doc();
    const rest = getEvents().filter(x => x.id !== rec.id);
    doc.events = [...rest, rec];
    X.save();
    o.close();
    renderOverview();
  });
}

// ===================================================================================================
// 7. Settings: "On this phone" for everybody, "Family" for admin and root
// ===================================================================================================
const VIEW_CHOICES = [['tree', 'Tree'], ['diagram', 'Chart'], ['relations', 'Connections'], ['columns', 'Browse'], ['list', 'Directory'], ['overview', 'Overview']];
const DATE_CHOICES = [['dmy', '5 Jan 2001'], ['mdy', 'Jan 5, 2001'], ['ymd', '2001-01-05'], ['num', '05/01/2001'], ['long', '5 January 2001']];

function segRow(title, hint, opts, current, onPick)
{
  const box = h('div', { class: 'seg disp-seg' });
  const draw = (cur) => box.replaceChildren(...opts.map(([v, label, icon]) =>
    h('button', { type: 'button', class: 'seg-option' + (cur === v ? ' on' : ''), onclick: () => { onPick(v); draw(v); } },
      h('span', {}, icon ? h('i', { class: 'fas fa-' + icon }) : null, icon ? ' ' : '', label))));
  draw(current);
  return h('div', { class: 'form-group set-row' }, h('span', { class: 'form-label' }, title), hint ? h('small', { class: 'set-hint' }, hint) : null, box);
}

function selectRow(title, hint, opts, current, onPick)
{
  const sel = h('select', { class: 'auth-input' }, ...opts.map(([v, label]) => h('option', { value: v }, label)));
  sel.value = current;
  sel.onchange = () => onPick(sel.value);
  return h('div', { class: 'form-group set-row' }, h('span', { class: 'form-label' }, title), hint ? h('small', { class: 'set-hint' }, hint) : null, sel);
}

function switchRow(title, hint, on, onChange)
{
  const b = h('button', { type: 'button', class: 'set-switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(!!on) },
    h('span', { class: 'set-switch-text' }, h('strong', {}, title), hint ? h('small', {}, hint) : null), h('span', { class: 'set-knob' }));
  b.onclick = () => { on = !on; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); onChange(on); };
  return b;
}

/** A button that acts on the second tap. */
function sureButton(icon, label, fn)
{
  const b = h('button', { type: 'button', class: 'ps-btn' });
  const idle = () => { b.dataset.sure = ''; b.replaceChildren(h('i', { class: 'fas fa-' + icon }), ' ' + label); };
  idle();
  b.onclick = () =>
  {
    if (b.dataset.sure === '1') return fn();
    b.dataset.sure = '1'; b.textContent = 'Tap again'; setTimeout(idle, 3000);
  };
  return b;
}

const group = (title, ...rows) => h('section', { class: 'set-group' }, h('h3', {}, title), ...rows);
const switches = (...rows) => h('div', { class: 'set-grid' }, ...rows);
const field = (label, control) => h('div', { class: 'form-group set-row' }, h('span', { class: 'form-label' }, label), control);
const canFamilySettings = () => ['admin', 'root'].includes(getSession()?.role);

// ---- logins: the same row and form in Settings and on a profile ---------------------------------
const ROLE_NAMES = { viewer: 'Viewer', writer: 'Writer', admin: 'Admin' };
const usersUrl = (uid) => `/family/${encodeURIComponent(currentFamily())}/users` + (uid ? '/' + uid : '');
const isRoot = () => getSession()?.role === 'root';
const mayChange = (u) => u.role !== 'admin' || isRoot();     // only root manages admins

function userRow(u, where, onEdit)
{
  return h('div', { class: 'usr-row' + (u.disabled ? ' off' : '') },
    h('span', { class: 'usr-avatar' }, (u.label || '?').charAt(0).toUpperCase()),
    h('span', { class: 'usr-name' }, h('strong', {}, u.label), h('small', {}, where)),
    h('span', { class: 'usr-chip ' + u.role }, ROLE_NAMES[u.role]),
    u.disabled ? h('span', { class: 'usr-chip off' }, 'Off') : null,
    h('button', { type: 'button', class: 'ps-btn usr-edit', 'aria-label': 'Invite', title: 'Invite', onclick: (e) => shareUrl(inviteLink(u.label), 'Family tree invite', e.currentTarget) }, h('i', { class: 'fas fa-link' })),
    mayChange(u) ? h('button', { type: 'button', class: 'ps-btn usr-edit', 'aria-label': 'Edit', onclick: () => onEdit(u) }, h('i', { class: 'fas fa-pen' })) : null);
}

/** Add (u null) or edit a login. `person` is the profile it is opened from; `done` redraws the caller. */
function userForm(u, { person, done })
{
  const linked = u ? u.person : person?.serial;
  const d = { role: u?.role || 'viewer', person: linked != null ? String(linked) : '', disabled: !!u?.disabled };
  const roles = (isRoot() ? ['viewer', 'writer', 'admin'] : ['viewer', 'writer']).map(r => [r, ROLE_NAMES[r]]);
  const people = [['', 'None'], ...(X ? X.members() : []).map(m => [String(m.serial), `${m.name || 'Unnamed'} #${m.serial}`])];
  const name = h('input', { class: 'auth-input', type: 'text', maxlength: 40, autocomplete: 'off', value: u ? u.label : String(person?.name || '').slice(0, 40) });
  const pin = h('input', { type: 'text', inputmode: 'numeric', maxlength: 12, autocomplete: 'off', class: 'auth-input usr-pin', placeholder: u ? 'Leave empty' : '4-12 digits' });
  const save = h('button', { type: 'button', class: 'auth-btn' }, 'Save');
  const err = status();
  save.onclick = async () =>
  {
    const body = { label: name.value.trim(), role: d.role, person: d.person ? Number(d.person) : null };
    if (pin.value) body.pin = pin.value;
    if (!u && !pin.value) { say(err, 'PIN needed', true); return; }
    if (u) body.disabled = d.disabled;
    try { await api(usersUrl(u?.id), u ? 'PATCH' : 'POST', body); await done(); }
    catch (e) { say(err, e.message, true); }
  };
  const cancel = h('button', { type: 'button', class: 'ps-btn', onclick: () => done() }, 'Cancel');
  const del = u ? sureButton('trash', 'Delete', async () =>
  {
    try { await api(usersUrl(u.id), 'DELETE'); await done(); } catch (e) { say(err, e.message, true); }
  }) : null;
  return h('div', {}, group(u ? 'Edit user' : 'Add user',
    field('Name', name),
    field(u ? 'New PIN' : 'PIN', pin),
    selectRow('Role', null, roles, d.role, v => { d.role = v; }),
    selectRow('Person', null, people, d.person, v => { d.person = v; }),
    ...(u ? [switchRow('Disabled', null, d.disabled, on => { d.disabled = on; })] : []),
    h('div', { class: 'ps-actions set-actions' }, save, cancel, del)), err);
}

export function openSettings(startTab = 'local')
{
  const body = h('div', { class: 'auth-form set-sheet' });
  const o = overlay('Settings', body);
  o.box.classList.add('set-overlay');
  const tabs = h('div', { class: 'mg-tabs' });
  const pane = h('div', { class: 'set-pane' });
  body.append(tabs, pane);

  const save = (key, value) =>
  {
    const l = readLocal();
    l[key] = value;
    writeLocal(l);
    applySettings();
    X?.refreshSettings?.();
  };

  const localPane = () =>
  {
    const l = { ...LOCAL_DEFAULTS, ...readLocal() };
    const fam = familySettings();
    const members = X ? X.members() : [];
    const me = X?.me();
    const pickMe = X ? selectRow('You are', null, [['', 'Nobody'], ...members.map(m => [String(m.serial), `${m.name || 'Unnamed'} #${m.serial}`])], me ? String(X.person(me.path)?.serial ?? '') : '', (v) => X.setMe(v ? Number(v) : null)) : null;
    const clearCopy = sureButton('broom', 'Clear saved copy', () =>
    {
      try { Object.keys(localStorage).filter(k => k.startsWith('familyTree')).forEach(k => localStorage.removeItem(k)); } catch (err) { /* blocked */ }
      reload();
    });
    const reset = sureButton('rotate-left', 'Reset settings', () =>
    {
      writeLocal({});
      try { Object.keys(localStorage).filter(k => /^(me|lastPerson|lastSeen):/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (err) { /* blocked */ }
      applySettings();
      X?.setMe?.(null);
      X?.refreshSettings?.();
      o.close();
      openSettings('local');
    });

    return h('div', {},
      group('Display',
        segRow('Theme', null, [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], l.theme, v => save('theme', v)),
        segRow('Text size', null, [['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'XL']], l.text, v => save('text', v)),
        segRow('Relation words', null, [['default', 'Default'], ['english', 'English'], ['local', 'Urdu']], l.terms, v => save('terms', v)),
        selectRow('Date format', null, [['default', 'Default'], ...DATE_CHOICES], l.dateFormat, v => save('dateFormat', v)),
        switches(
        switchRow('Compact cards', null, !!l.compact, on => save('compact', on)),
        switchRow('Less motion', null, effective('motion') === 'reduce', on => save('motion', on ? 'reduce' : 'normal')))),
      group('Startup',
        selectRow('First view', null, [['default', 'Default'], ['last', 'Last used'], ...VIEW_CHOICES], l.startView, v => save('startView', v)),
        segRow('Tree starts', null, [['default', 'Default'], ['collapsed', 'Closed'], ['expanded', 'Open']], l.startTree, v => save('startTree', v)),
        segRow('Go to', null, [['default', 'Last person'], ['root', 'Top']], l.startPerson, v => save('startPerson', v))),
      group('Cards show', switches(
        switchRow('Pictures', null, l.cardPics !== false, on => save('cardPics', on)),
        switchRow('Contacts', null, l.cardContact !== false, on => save('cardContact', on)),
        switchRow('Address', null, l.cardAddress !== false, on => save('cardAddress', on)),
        switchRow('Notes', null, l.cardNotes !== false, on => save('cardNotes', on)),
        switchRow('Serial number', null, l.cardSerial !== false, on => save('cardSerial', on)))),
      group('This device',
        pickMe,
        h('div', { class: 'ps-actions set-actions' }, clearCopy, reset)));
  };

  const familyPane = () =>
  {
    const doc = X?.doc();
    if (!doc) return h('p', { class: 'auth-hint' }, 'The tree is still loading.');
    const s = familySettings(doc);
    const draft = { defaultView: s.defaultView, terms: s.terms, dateFormat: s.dateFormat, startTree: s.startTree, features: { ...s.features }, contacts: { ...s.contacts }, visitors: { ...s.visitors } };
    const name = h('input', { class: 'auth-input', type: 'text', maxlength: 80, value: doc.familyName || '' });
    const tagline = h('input', { class: 'auth-input', type: 'text', maxlength: 120, placeholder: 'Discover your heritage, preserve your legacy', value: doc.tagline || '' });
    const msg = status();
    const saveBtn = h('button', { type: 'button', class: 'auth-btn' }, 'Save');
    saveBtn.onclick = () =>
    {
      doc.familyName = name.value.trim() || doc.familyName || 'Family Tree';
      if (tagline.value.trim()) doc.tagline = tagline.value.trim(); else delete doc.tagline;
      doc.settings = draft;
      X.save();
      applySettings();
      X.refreshSettings?.();
      renderOverview();
      say(msg, 'Saved', false);
    };
    const feat = (key, title, hint) => switchRow(title, hint, draft.features[key] !== false, on => { draft.features[key] = on; });
    const visitor = (key, title) => switchRow(title, null, draft.visitors[key] !== false, on => { draft.visitors[key] = on; });
    const contact = (key, title) => switchRow(title, null, draft.contacts[key] !== false, on => { draft.contacts[key] = on; });
    return h('div', {},
      group('Name',
        field('Family name', name),
        field('Tagline', tagline)),
      group('New visitors',
        selectRow('First view', null, [['last', 'Last used'], ...VIEW_CHOICES], draft.defaultView, v => { draft.defaultView = v; }),
        segRow('Relation words', null, [['english', 'English'], ['local', 'Urdu']], draft.terms, v => { draft.terms = v; }),
        selectRow('Date format', null, DATE_CHOICES, draft.dateFormat, v => { draft.dateFormat = v; }),
        segRow('Tree starts', null, [['collapsed', 'Closed'], ['expanded', 'Open']], draft.startTree, v => { draft.startTree = v; })),
      group('Features', switches(
        feat('events', 'Events', null),
        feat('stats', 'Statistics', null),
        feat('timeline', 'Timeline', null),
        feat('news', "What's new", null),
        feat('suggest', 'Suggestions', null))),
      group('Readers see', switches(
        contact('phone', 'Phones'), contact('email', 'Emails'), contact('address', 'Addresses'))),
      group('Visitors see', switches(visitor('tree', 'Tree'), visitor('photos', 'Photos'))),
      saveBtn, msg,
      getSession()?.role === 'root' ? group('Danger', sureButton('trash', 'Delete tree', () => X.deleteTree().catch(e => say(msg, e.message)))) : null);
  };

  // ---- Users: add people, change role, disable, new PIN, delete ----
  const usersPane = () =>
  {
    const wrap = h('div', {});
    const msg = status();
    const form = (u) => wrap.replaceChildren(userForm(u, { done: draw }));
    const draw = async () =>
    {
      let list = [];
      try { list = await api(usersUrl()); } catch (e) { wrap.replaceChildren(h('p', { class: 'auth-hint' }, e.message)); return; }
      const add = h('button', { type: 'button', class: 'auth-btn usr-add', onclick: () => form(null) }, h('i', { class: 'fas fa-plus' }), ' Add user');
      const personName = (n) => n == null ? '' : X?.members().find(m => m.serial === n)?.name || '#' + n;
      wrap.replaceChildren(
        group('Users', ...(list.length ? list.map(u => userRow(u, personName(u.person), form))
          : [h('div', { class: 'usr-empty' }, h('i', { class: 'fas fa-users' }), h('span', {}, 'No users'))])),
        add, msg);
    };
    draw();
    return wrap;
  };

  const draw = (which) =>
  {
    tab = which;
    tabs.replaceChildren(
      h('button', { type: 'button', class: 'mg-tab' + (tab === 'local' ? ' on' : ''), onclick: () => draw('local') }, 'Phone'),
      ...(canFamilySettings() ? [h('button', { type: 'button', class: 'mg-tab' + (tab === 'family' ? ' on' : ''), onclick: () => draw('family') }, 'Family')] : []),
      ...(canFamilySettings() && currentFamily() ? [h('button', { type: 'button', class: 'mg-tab' + (tab === 'users' ? ' on' : ''), onclick: () => draw('users') }, 'Users')] : []));
    tabs.hidden = tabs.children.length < 2;
    pane.replaceChildren(tab === 'users' && canFamilySettings() ? usersPane() : tab === 'family' && canFamilySettings() ? familyPane() : localPane());
  };
  let tab = tab0(startTab);
  draw(tab);
  return o;
}
const tab0 = (t) => (t === 'family' && canFamilySettings() ? 'family' : 'local');

// ===================================================================================================
// 8. Bulk add: paste a list, get a branch of the tree
// ===================================================================================================
const BULK_HELP = `One person per line:  Name, M or F, birth date (optional)
Indent 2 spaces for children. Start a line with + for a spouse.

Ahmed, M, 1950-03-02
+ Sara, F, 1954-07-19
  Imran, M, 1978-01-10
  + Nida, F
    Zoya, F, 2005-05-05
  Rubina, F`;

/** Turns the pasted text into people. Returns { people: [top-level nodes], count, errors[] }. */
export function parseBulk(text, targetGender)
{
  const errors = [];
  const top = [];
  const lastAt = [];          // lastAt[depth] = latest non-spouse person on that level
  let count = 0;
  String(text || '').split(/\r?\n/).forEach((raw, idx) =>
  {
    if (!raw.trim()) return;
    const line = idx + 1;
    const lead = /^[ \t]*/.exec(raw)[0].replace(/\t/g, '  ').length;
    const depth = Math.floor(lead / 2);
    let body = raw.trim();
    const spouse = body.startsWith('+');
    if (spouse) body = body.slice(1).trim();
    const [nameRaw, genRaw, dobRaw] = body.split(',').map(x => x.trim());
    if (!nameRaw) { errors.push(`Line ${line}: no name`); return; }
    const g = String(genRaw || '').toLowerCase();
    let gender = g.startsWith('f') ? 'Female' : g.startsWith('m') ? 'Male' : '';
    if (dobRaw && !/^\d{4}-\d{2}-\d{2}$/.test(dobRaw)) { errors.push(`Line ${line}: birth date must look like 1950-03-02`); return; }
    // 2000-13-45 has the right shape but is no day; nobody is born tomorrow
    if (dobRaw && !(new Date(dobRaw + 'T00:00:00Z').toJSON()?.startsWith(dobRaw) && dobRaw <= new Date().toLocaleDateString('en-CA'))) { errors.push(`Line ${line}: bad date`); return; }
    if (nameRaw.length > 100) { errors.push(`Line ${line}: long name`); return; }
    const node = { name: nameRaw, gender, maritalStatus: spouse ? 'Married' : 'Single', status: 'alive', spouses: [], children: [] };
    if (dobRaw) node.dob = dobRaw;
    let owner = null;
    if (spouse)
    {
      owner = lastAt[depth] || null;
      if (!owner && depth === 0) owner = { target: true, spouses: top, gender: targetGender, isTarget: true };
      if (!owner) { errors.push(`Line ${line}: a + line must come right after the person it belongs to`); return; }
      if (!gender) gender = owner.gender === 'Female' ? 'Male' : owner.gender === 'Male' ? 'Female' : 'Male';
      node.gender = gender;
      if (owner.isTarget) top.push({ ...node, asSpouse: true });
      else { owner.spouses.push(node); owner.maritalStatus = 'Married'; }
    }
    else
    {
      if (!gender) { errors.push(`Line ${line}: write M or F after the name`); return; }
      node.gender = gender;
      if (depth === 0) top.push(node);
      else
      {
        const parent = lastAt[depth - 1];
        if (!parent) { errors.push(`Line ${line}: indented too far, there is no parent above it`); return; }
        parent.children.push(node);
      }
      lastAt[depth] = node;
      lastAt.length = depth + 1;
    }
    count++;
  });
  return { people: top, count, errors };
}

export function openBulkAdd()
{
  if (!['admin', 'root'].includes(getSession()?.role)) return;
  const members = X.members();
  const msg = status();
  const where = h('select', { class: 'auth-input' }, ...members.map(m => h('option', { value: m.path }, `${'· '.repeat(Math.max(0, m.generation - 1))}${m.name || 'Unnamed'} #${m.serial}`)));
  const area = h('textarea', { class: 'auth-input bulk-area', rows: 9, spellcheck: 'false', placeholder: BULK_HELP });
  const preview = h('div', { class: 'bulk-preview' });
  const go = h('button', { class: 'auth-btn', type: 'submit', disabled: true }, 'Add people');
  const form = h('form', { class: 'auth-form' },
    h('label', { class: 'form-label' }, 'Add under'), where,
    h('label', { class: 'form-label' }, 'People (one per line)'), area, preview, go, msg);
  const o = overlay('Bulk add people', form, { leave: keeper(form) });
  const parsed = () => parseBulk(area.value, X.person(where.value)?.gender);
  const refresh = () =>
  {
    const r = parsed();
    go.disabled = !r.count || r.errors.length > 0;
    go.textContent = r.count ? `Add ${pluralize(r.count, 'person')}` : 'Add people';
    preview.replaceChildren(...(r.errors.length ? r.errors.slice(0, 6).map(t => h('div', { class: 'bulk-err' }, h('i', { class: 'fas fa-triangle-exclamation' }), ' ' + t))
      : r.count ? [h('div', { class: 'bulk-ok' }, h('i', { class: 'fas fa-circle-check' }), ` ${pluralize(r.count, 'person')} ready to add under ${X.person(where.value)?.name || 'this person'}`)] : []));
  };
  area.addEventListener('input', refresh);
  where.addEventListener('change', refresh);
  form.addEventListener('submit', async (e) =>
  {
    e.preventDefault();
    const r = parsed();
    if (!r.count || r.errors.length || area.readOnly) return;
    area.readOnly = go.disabled = true;
    say(msg, 'Adding…', false);
    const { added, state } = await X.bulkAdd(where.value, r.people);
    say(msg, state || `Added ${pluralize(added, 'person')}.`, !!state);
    setTimeout(o.close, state ? 2000 : 900);
  });
  return o;
}

// ===================================================================================================
// 9. Data check and duplicates
// ===================================================================================================
const toTime = (s) => { const d = parseDate(s); return d ? Date.UTC(d.y, d.m - 1, d.d) : null; };
const fold = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

function closeNames(a, b)
{
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 2 || a.length < 5) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++)
  {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] <= 2;
}

export function findProblems()
{
  const ms = X.members();
  const rows = ms.map(m => ({ m, p: X.person(m.path) })).filter(r => r.p);
  const out = [];
  const add = (sev, text, path) => out.push({ sev, text, path });
  const today = Date.now();
  const serials = new Map();
  rows.forEach(r => { if (r.m.serial != null) serials.set(r.m.serial, (serials.get(r.m.serial) || 0) + 1); });
  for (const [s, n] of serials) if (n > 1) add('error', `Serial #${s} is used by ${n} people`, rows.find(r => r.m.serial === s).m.path);

  let noDob = 0;
  rows.forEach(({ m, p }) =>
  {
    const nm = p.name || 'Unnamed';
    const b = toTime(p.dob), d = toTime(p.dod);
    if (!p.name) add('warn', `Person #${m.serial} has no name`, m.path);
    if (!p.gender) add('warn', `${nm} has no gender`, m.path);
    if (b && d && d < b) add('error', `${nm} died before being born`, m.path);
    if (b && b > today) add('warn', `${nm} has a birth date in the future`, m.path);
    if (b && !d && !isGone(p) && (today - b) / 31557600000 > 110) add('warn', `${nm} would be over 110 years old, but is not marked deceased`, m.path);
    if (!b && !isGone(p)) noDob++;
    if (m.relation !== 'spouse' && p.maritalStatus === 'Married' && !m.spousesCount) add('warn', `${nm} is marked Married but has no spouse recorded`, m.path);
    if (m.relation === 'spouse' && p.maritalStatus === 'Single') add('warn', `${nm} is a spouse but marked Single`, m.path);
    // parents of this person: the person above, and the owner of that person when it is a spouse
    if (m.relation === 'child' && b)
    {
      const parentPaths = [];
      const up = m.path.replace(/\.children\[\d+\]$/, '');
      parentPaths.push(up);
      const asSpouse = up.replace(/\.spouses\[\d+\]$/, '');
      if (asSpouse !== up) parentPaths.push(asSpouse);
      parentPaths.forEach(pp =>
      {
        const par = X.person(pp);
        if (!par) return;
        const pb = toTime(par.dob), pd = toTime(par.dod);
        const pn = par.name || 'Unnamed';
        if (pb && b < pb) add('error', `${nm} was born before their parent ${pn}`, m.path);
        else if (pb && (b - pb) / 31557600000 < 12) add('warn', `${pn} would be under 12 when ${nm} was born`, m.path);
        if (pd && b - pd > 300 * 86400000) add('warn', `${nm} was born more than 9 months after ${pn} died`, m.path);
      });
    }
    (Array.isArray(p.links) ? p.links : []).forEach(l => { if (l && !serials.has(l.serial)) add('warn', `${nm} is linked to #${l.serial}, who is not in the tree`, m.path); });
    if (p.coParent != null && !serials.has(p.coParent)) add('warn', `${nm}'s other parent #${p.coParent} is not in the tree`, m.path);
  });
  if (noDob) out.push({ sev: 'info', text: `${pluralize(noDob, 'living person')} ${noDob === 1 ? 'has' : 'have'} no date of birth`, path: null });
  const rank = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.sev] - rank[b.sev]);
}

export function findDuplicates()
{
  const rows = X.members().map(m => ({ m, p: X.person(m.path) })).filter(r => r.p && r.p.name);
  const groups = [];
  const used = new Set();
  rows.forEach((a, i) =>
  {
    if (used.has(i)) return;
    const na = fold(a.p.name);
    const same = [a];
    rows.forEach((b, j) =>
    {
      if (j <= i || used.has(j)) return;
      const nb = fold(b.p.name);
      const sameBirth = a.p.dob && a.p.dob === b.p.dob;
      if (na === nb || (sameBirth && closeNames(na, nb))) { same.push(b); used.add(j); }
    });
    if (same.length > 1)
    {
      used.add(i);
      const births = new Set(same.map(r => r.p.dob).filter(Boolean));
      const sure = same.length > births.size && births.size === 1 && same.every(r => r.p.dob);
      groups.push({ rows: same, why: sure ? 'Same name and same birth date' : 'Same name', strong: sure });
    }
  });
  return groups.sort((a, b) => Number(b.strong) - Number(a.strong));
}

export function openChecks()
{
  if (!['admin', 'root'].includes(getSession()?.role)) return;
  const problems = findProblems();
  const dups = findDuplicates();
  let tab = 'problems';
  const list = h('div', { class: 'mg-list' });
  const tabs = h('div', { class: 'mg-tabs' });
  const body = h('div', { class: 'auth-form acct' }, tabs, list);
  const o = overlay('Check data', body);
  const icon = { error: 'circle-xmark', warn: 'triangle-exclamation', info: 'circle-info' };
  const draw = () =>
  {
    tabs.replaceChildren(
      h('button', { type: 'button', class: 'mg-tab' + (tab === 'problems' ? ' on' : ''), onclick: () => { tab = 'problems'; draw(); } }, `Problems (${problems.length})`),
      h('button', { type: 'button', class: 'mg-tab' + (tab === 'dups' ? ' on' : ''), onclick: () => { tab = 'dups'; draw(); } }, `Duplicates (${dups.length})`));
    if (tab === 'problems')
    {
      list.replaceChildren(...(problems.length ? problems.slice(0, 200).map(p => h('button', { type: 'button', class: 'chk-row ' + p.sev, disabled: !p.path, onclick: () => p.path && openPerson(p.path) },
        h('i', { class: 'fas fa-' + icon[p.sev] }), h('span', {}, p.text)))
        : [h('p', { class: 'auth-hint' }, 'No problems found. The dates and links all make sense.')]));
    }
    else
    {
      list.replaceChildren(...(dups.length ? dups.slice(0, 100).map(g => h('div', { class: 'mg-card' },
        h('div', { class: 'mg-title' }, h('strong', {}, g.rows[0].p.name), h('span', { class: 'mg-field' }, g.why + (g.strong ? ' (likely the same person)' : ''))),
        ...g.rows.map(r => h('button', { type: 'button', class: 'chk-row info', onclick: () => openPerson(r.m.path) },
          h('i', { class: 'fas fa-user' }), h('span', {}, `#${r.m.serial} ${r.p.name}` + (r.p.dob ? `, born ${fmt(parseDate(r.p.dob))}` : '') + (r.m.ownerName ? `, ${r.m.relation === 'child' ? 'child' : 'spouse'} of ${r.m.ownerName}` : ''))))))
        : [h('p', { class: 'auth-hint' }, 'No duplicate names found.')]));
    }
  };
  draw();
  return o;
}


// ===================================================================================================
// 10. "Does this person already exist?" asked before a new spouse or child is added
// ===================================================================================================
/** Resolves to 'use' (link the existing person as spouse), 'new' (add anyway) or 'cancel'. */
export function askDuplicate(type, name, matches)
{
  return new Promise((resolve) =>
  {
    let done = false;
    const finish = (v) => { if (done) return; done = true; o.close(); resolve(v); };
    const who = (m) => `#${m.serial}${m.dob ? ', born ' + fmt(parseDate(m.dob)) : ''}${m.ownerName ? `, ${m.relation === 'child' ? 'child' : 'spouse'} of ${m.ownerName}` : ''}`;
    const body = h('div', { class: 'auth-form acct' },
      h('p', { class: 'auth-hint' }, `${matches.length === 1 ? 'Someone' : 'People'} called "${name}" ${matches.length === 1 ? 'is' : 'are'} already in the tree. If it is the same person, do not add a copy.`),
      ...matches.map(m => h('div', { class: 'mg-card' },
        h('div', { class: 'mg-title' }, h('strong', {}, m.name), h('span', { class: 'mg-field' }, who(m))),
        type === 'spouse'
          ? h('button', { type: 'button', class: 'ps-btn ok', onclick: () => finish({ use: m.serial }) }, h('i', { class: 'fas fa-link' }), ' Yes, this is the person: link as spouse')
          : h('button', { type: 'button', class: 'ps-btn', onclick: () => { finish('cancel'); openPerson(m.path); } }, 'Look at this person'))),
      h('div', { class: 'mg-btns' },
        h('button', { type: 'button', class: 'ps-btn', onclick: () => finish('new') }, 'No, add a new person'),
        h('button', { type: 'button', class: 'ps-btn', onclick: () => finish('cancel') }, 'Cancel')));
    const o = overlay('Already in the tree?', body, { onClose: () => finish('cancel') });
  });
}


// ===================================================================================================
// 11. Shajra: the line of ancestors above a person
// ===================================================================================================
/** Every person on the way from the root down to this path. Spouses on the way are the mothers (or fathers) of the next child. */
function ancestry(path)
{
  const chain = [{ path: 'root', kind: 'person' }];
  const re = /(spouses|children)\[(\d+)\]/g;
  let prefix = 'root', m;
  while ((m = re.exec(path)) !== null)
  {
    prefix += `.${m[1]}[${m[2]}]`;
    chain.push({ path: prefix, kind: m[1] === 'spouses' ? 'spouse' : 'child' });
  }
  return chain;
}

/**
 * The line from the oldest ancestor down to the person, each entry with `mate`: the other parent of the
 * next one in line. That is the partner the child is recorded under, else the child's recorded other
 * parent, else the only spouse.
 */
function shajraEntries(path)
{
  const out = [];
  let under = null;                                          // the partner the next child is recorded under
  for (const c of ancestry(path))
  {
    const m = X.person(c.path);
    if (!m) continue;
    if (c.kind === 'spouse') { under = { path: c.path, m }; continue; }
    const parent = out[out.length - 1];
    if (parent)
    {
      const spouses = parent.m.spouses || [];
      const named = m.coParent != null && X.members().find(x => x.serial === m.coParent);
      const only = spouses.length === 1 ? { path: `${parent.path}.spouses[0]`, m: spouses[0] } : null;
      parent.mate = under || (named ? { path: named.path, m: X.person(named.path) } : only);
    }
    under = null;
    out.push({ path: c.path, m });
  }
  return out;
}

/** Father first. */
const couple = (x) => [x, x.mate].filter(p => p?.m).sort((a, b) => (a.m.gender === 'Female') - (b.m.gender === 'Female'));

function lineageSection(path)
{
  const m = X.person(path);
  if (!m) return null;
  const line = shajraEntries(path);
  if (line.length < 2 || ancestry(path).slice(-1)[0].kind === 'spouse') return null;
  const name = (p) => p.m.name || 'Unnamed';
  const son = (p) => (p.gender === 'Female' ? 'daughter' : 'son');
  const up = line.slice().reverse();
  const text = up.slice(1).reduce((said, parents, i) => `${said}, ${son(up[i].m)} of ${couple(parents).map(name).join(' and ')}`, name(up[0]));
  const copy = h('button', { type: 'button', class: 'ps-btn' }, h('i', { class: 'fas fa-copy' }), ' Copy');
  copy.onclick = async () =>
  {
    try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch (e) { copy.textContent = 'Could not copy'; }
    setTimeout(() => { copy.innerHTML = '<i class="fas fa-copy"></i> Copy'; }, 1600);
  };
  const life = (p) =>
  {
    const born = parseDate(p.m.dob)?.y, died = parseDate(p.m.dod)?.y;
    return born || died ? h('small', {}, ` ${born || '?'}–${died || ''}`) : null;
  };
  const go = (p) => h('button', { type: 'button', 'data-goto': p.path, onclick: () => { document.querySelector('.ps-overlay .auth-x')?.click(); openPerson(p.path); } },
    h('b', {}, name(p)), life(p));
  return h('section', { class: 'ps-section' }, h('h3', {}, 'Lineage (shajra)'),
    h('ol', { class: 'ps-shajra' }, ...line.map((x, i) => h('li', { class: i === line.length - 1 ? 'me' : '' },
      couple(x).flatMap((p, n) => (n ? [h('span', {}, '&'), go(p)] : [go(p)]))))),
    h('div', { class: 'ps-actions' }, copy));
}

// ===================================================================================================
// 12. Compare two people
// ===================================================================================================
export function openCompare(pathA)
{
  const people = X.members();
  const select = h('select', { class: 'auth-input' }, h('option', { value: '' }, 'Choose a person…'),
    ...people.filter(p => p.path !== pathA).map(p => h('option', { value: p.path }, `${p.name || 'Unnamed'} #${p.serial}`)));
  const out = h('div', { class: 'cmp' });
  const body = h('div', { class: 'auth-form' }, h('p', { class: 'auth-hint' }, `Compare ${X.person(pathA)?.name || 'this person'} with:`), select, out);
  const o = overlay('Compare', body);

  const facts = (path) =>
  {
    const p = X.person(path), info = people.find(x => x.path === path) || {};
    const gone = isGone(p), b = parseDate(p.dob), d = parseDate(p.dod), age = X.ageOf(p);
    return {
      Name: p.name || 'Unnamed', Gender: p.gender || '—', Born: b ? fmt(b) : '—',
      [gone ? 'Died' : 'Age']: gone ? (d ? fmt(d) + (age != null ? `, aged ${age}` : '') : 'Deceased') : (age != null ? String(age) : '—'),
      Religion: p.religion || '—', Place: placeOf(p.address) || '—', Generation: String(info.generation || '—'),
      Spouses: String(info.spousesCount ?? 0), Children: String(info.childrenCount ?? 0)
    };
  };
  const draw = () =>
  {
    out.replaceChildren();
    if (!select.value) return;
    const A = facts(pathA), B = facts(select.value);
    const keys = [...new Set([...Object.keys(A), ...Object.keys(B)])];
    const rel = X.relation(pathA, select.value);
    // lowest common ancestor on the tree path (spouses excluded)
    const ca = ancestry(pathA).filter(c => c.kind !== 'spouse').map(c => c.path);
    const cb = new Set(ancestry(select.value).filter(c => c.kind !== 'spouse').map(c => c.path));
    const common = ca.filter(p => cb.has(p)).pop();
    const lca = common ? X.person(common) : null;
    out.append(
      rel ? h('p', { class: 'cmp-rel' }, h('i', { class: 'fas fa-link' }), ' ' + rel) : h('p', { class: 'auth-hint' }, 'No family connection was found between them.'),
      lca ? h('p', { class: 'cmp-rel' }, h('i', { class: 'fas fa-sitemap' }), ' Closest shared ancestor on the tree: ' + (lca.name || 'Unnamed')) : null,
      h('table', { class: 'cmp-table' }, ...keys.map(k => h('tr', { class: A[k] === B[k] ? 'same' : '' }, h('th', {}, k), h('td', {}, A[k] ?? '—'), h('td', {}, B[k] ?? '—')))));
  };
  select.onchange = draw;
  return o;
}

// ===================================================================================================
// 13. What's new: recent changes, the same for everybody
// ===================================================================================================
const seenKey = () => 'lastSeen:' + (currentFamily() || '');
async function loadChanges()
{
  try
  {
    const res = await serverFetch(`/public/family/${encodeURIComponent(currentFamily())}/changes`);
    return res.ok ? await res.json() : [];
  }
  catch (e) { return []; }
}

async function markNewDot()
{
  const btn = document.querySelector('.view-btn[data-view="overview"]');
  if (!btn || !currentFamily() || !featureOn('news') || !seesChanges()) return;
  btn.querySelector('.new-dot')?.remove();
  let seen = Number(localStorage.getItem(seenKey()) || 0);
  if (!seen) { try { localStorage.setItem(seenKey(), String(Date.now())); } catch (e) { /* blocked */ } return; }   // first visit: nothing is "new" yet
  const fresh = (await loadChanges()).filter(c => c.at > seen).length;
  if (fresh) btn.append(h('span', { class: 'new-dot', title: fresh + ' new changes' }, String(Math.min(fresh, 9))));
}

function newsPane()
{
  const box = h('div', { class: 'ov-pane' }, h('p', { class: 'auth-hint' }, 'Loading…'));
  const seen = Number(localStorage.getItem(seenKey()) || 0);
  loadChanges().then(list =>
  {
    if (!list.length) { box.replaceChildren(h('div', { class: 'ov-empty' }, h('i', { class: 'fas fa-bell' }), h('strong', {}, 'Nothing new yet'))); return; }
    const day = (t) => new Date(t).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    const nodes = [];
    let last = '';
    list.forEach(c =>
    {
      const d = day(c.at);
      if (d !== last) { nodes.push(h('h3', { class: 'ov-h' }, d)); last = d; }
      nodes.push(h('div', { class: 'ov-row news' + (c.at > seen ? ' fresh' : '') },
        h('span', { class: 'ov-ico' }, h('i', { class: 'fas fa-pen-nib' })),
        h('span', { class: 'ov-main' }, h('strong', {}, c.text), h('small', {}, new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })))));
    });
    box.replaceChildren(...nodes);
    try { localStorage.setItem(seenKey(), String(Date.now())); } catch (e) { /* blocked */ }
    document.querySelector('.view-btn[data-view="overview"] .new-dot')?.remove();
  });
  return box;
}
