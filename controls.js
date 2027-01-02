// App-styled replacements for the browser's own dropdowns, date and time pickers, suggestion lists
// and confirm/alert boxes. The original field stays in the page (hidden) and keeps holding the value,
// so forms and listeners work unchanged; anything added to the page later is upgraded by itself.
import { h, overlay } from './session.js';
import { formatYMD } from './settings.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n) => String(n).padStart(2, '0');
const icon = (name) => h('i', { class: 'fas fa-' + name, 'aria-hidden': 'true' });

// ---- one floating panel at a time ------------------------------------------------------------
let pop = null;

export function closePop()
{
  if (!pop) return;
  pop.box.remove();
  pop.anchor.setAttribute('aria-expanded', 'false');
  pop = null;
}

function place()
{
  if (!pop) return;
  if (!pop.anchor.isConnected) return closePop();
  const a = (pop.anchor.closest('.filter-chip, .field-pill') || pop.anchor).getBoundingClientRect();
  const { box } = pop;
  const view = window.visualViewport;
  const width = view?.width || innerWidth, height = view?.height || innerHeight;
  box.style.minWidth = Math.min(a.width, width - 16) + 'px';
  const below = height - a.bottom - 12, above = a.top - 12;
  const up = below < Math.min(box.scrollHeight, 260) && above > below;
  box.style.maxHeight = Math.max(120, up ? above : below) + 'px';
  // a searched list keeps its height while it filters, so the box being typed in does not move
  if (box.querySelector('.ui-search')) box.style.height = Math.min(pop.full ??= box.scrollHeight + 2, 340, Math.max(120, up ? above : below)) + 'px';
  box.style.left = Math.max(8, Math.min(a.left, width - box.offsetWidth - 8)) + 'px';
  box.style.top = (up ? Math.max(8, a.top - box.offsetHeight - 4) : a.bottom + 4) + 'px';
}

function openPop(anchor, cls, ...kids)
{
  closePop();
  const box = h('div', { class: 'ui-pop ' + cls }, ...kids);
  // the panel lives on <body>: page-level "clicked outside" handlers must not see its clicks
  for (const type of ['click', 'pointerdown']) box.addEventListener(type, (e) => e.stopPropagation());
  document.body.append(box);
  anchor.setAttribute('aria-expanded', 'true');
  pop = { box, anchor };
  place();
  return box;
}

document.addEventListener('pointerdown', (e) => { if (pop && !pop.box.contains(e.target) && !pop.anchor.contains(e.target)) closePop(); }, true);
document.addEventListener('keydown', (e) =>
{
  if (!pop) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const a = pop.anchor; closePop(); a.focus(); }
  else if (e.key === 'Tab') closePop();
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && pop.box.contains(document.activeElement))
  {
    e.preventDefault();
    const items = [...pop.box.querySelectorAll('button:not([hidden])')];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    items[(i + items.length) % items.length].focus();
  }
}, true);
document.addEventListener('scroll', (e) => { if (pop && !pop.box.contains(e.target)) place(); }, true);
window.addEventListener('resize', place);
window.visualViewport?.addEventListener('resize', place);     // the phone keyboard opening

// ---- shared plumbing -------------------------------------------------------------------------
const synced = new WeakMap();   // hidden field -> redraws its stand-in

/** Redraw whenever code sets the hidden field's value, not only when the user picks. */
function watchValue(el, proto, props, draw)
{
  for (const prop of props)
  {
    const own = Object.getOwnPropertyDescriptor(proto, prop);
    Object.defineProperty(el, prop, { configurable: true, get() { return own.get.call(el); }, set(v) { own.set.call(el, v); draw(); } });
  }
}

const emit = (el) => { for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true })); };

function standIn(el, cls, draw, open)
{
  const text = h('span', { class: 'ui-text' });
  const button = h('button', { type: 'button', class: `ui-field ${cls} ${el.className}`.trim(), 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-label': el.getAttribute('aria-label') },
    text, icon(cls === 'ui-date' ? 'calendar-day' : cls === 'ui-time' ? 'clock' : 'chevron-down'));
  // before the field, so a surrounding <label> opens the stand-in when its caption is clicked
  el.before(button);
  el.classList.add('ui-native');
  el.tabIndex = -1;
  el.setAttribute('aria-hidden', 'true');
  el.focus = () => button.focus();
  const redraw = () => { draw(text); button.hidden = el.hidden; button.disabled = el.disabled; };
  button.addEventListener('click', (e) =>
  {
    e.preventDefault();
    if (pop?.anchor === button) closePop(); else open(button);
  });
  el.addEventListener('change', redraw);
  synced.set(el, redraw);
  new MutationObserver(redraw).observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'value'] });
  redraw();
}

// ---- dropdown --------------------------------------------------------------------------------
const SEARCH_FROM = 8;   // longer lists get a search box

function searchBox(items)
{
  const input = h('input', { type: 'text', class: 'ui-search', placeholder: 'Search', 'aria-label': 'Search', autocomplete: 'off', spellcheck: 'false' });
  input.addEventListener('input', () =>
  {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const item of items) item.hidden = !words.every(w => item.textContent.toLowerCase().includes(w));
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); items.find(i => !i.hidden && !i.disabled)?.click(); } });
  return input;
}

function upgradeSelect(el)
{
  const draw = (text) => { text.textContent = el.options[el.selectedIndex]?.text ?? ''; };
  standIn(el, 'ui-select', draw, (anchor) =>
  {
    const items = [...el.options].map((o, i) => h('button', {
      type: 'button', class: 'ui-option' + (i === el.selectedIndex ? ' current' : ''), role: 'option', 'aria-selected': String(i === el.selectedIndex), disabled: o.disabled,
      onclick: () => { const changed = i !== el.selectedIndex; closePop(); anchor.focus(); if (changed) { el.selectedIndex = i; emit(el); } }
    }, o.text));
    const search = items.length > SEARCH_FROM ? searchBox(items) : null;
    const box = openPop(anchor, 'ui-list', ...(search ? [search] : []), ...items);
    box.setAttribute('role', 'listbox');
    const current = box.querySelector('.current') || items[0];
    current?.scrollIntoView({ block: 'nearest' });
    // on a touch screen the keyboard waits until the box is tapped, so the list is not covered at once
    (search && matchMedia('(pointer: fine)').matches ? search : current)?.focus({ preventScroll: true });
  });
  watchValue(el, HTMLSelectElement.prototype, ['value', 'selectedIndex'], () => synced.get(el)());
}

// ---- date and time ---------------------------------------------------------------------------
const readDate = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; };

function calendar(el, anchor)
{
  const now = new Date();
  const picked = readDate(el.value);
  let y = picked?.y ?? now.getFullYear(), m = (picked?.m ?? now.getMonth() + 1) - 1, mode = 'days';
  const set = (value) => { el.value = value; closePop(); anchor.focus(); emit(el); };
  const box = openPop(anchor, 'ui-cal');
  const cell = (label, on, onclick, extra = '') => h('button', { type: 'button', class: 'ui-cell' + (on ? ' current' : '') + extra, onclick }, label);
  const draw = () =>
  {
    const step = (by) => () =>
    {
      if (mode === 'years') y += by * 20;
      else if (mode === 'months') y += by;
      else { const next = new Date(y, m + by, 1); y = next.getFullYear(); m = next.getMonth(); }
      draw();
    };
    const head = h('div', { class: 'ui-cal-head' },
      h('button', { type: 'button', class: 'ui-cell', 'aria-label': 'Previous', onclick: step(-1) }, icon('chevron-left')),
      h('button', { type: 'button', class: 'ui-cell ui-title', 'data-tip': 'Pick month', onclick: () => { mode = 'months'; draw(); } }, MONTHS[m]),
      h('button', { type: 'button', class: 'ui-cell ui-title', 'data-tip': 'Pick year', onclick: () => { mode = 'years'; draw(); } }, String(y)),
      h('button', { type: 'button', class: 'ui-cell', 'aria-label': 'Next', onclick: step(1) }, icon('chevron-right')));
    let grid;
    if (mode === 'years')
    {
      const from = y - (y % 20);
      grid = h('div', { class: 'ui-grid cols-4' }, Array.from({ length: 20 }, (_, i) => cell(String(from + i), from + i === y, () => { y = from + i; mode = 'months'; draw(); })));
    }
    else if (mode === 'months')
      grid = h('div', { class: 'ui-grid cols-4' }, MONTHS.map((name, i) => cell(name, i === m, () => { m = i; mode = 'days'; draw(); })));
    else
    {
      const lead = new Date(y, m, 1).getDay(), count = new Date(y, m + 1, 0).getDate();
      grid = h('div', { class: 'ui-grid cols-7' },
        ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => h('span', { class: 'ui-dow' }, d)),
        Array.from({ length: lead }, () => h('span')),
        Array.from({ length: count }, (_, i) =>
        {
          const d = i + 1;
          const today = y === now.getFullYear() && m === now.getMonth() && d === now.getDate();
          return cell(String(d), picked && picked.y === y && picked.m === m + 1 && picked.d === d, () => set(`${y}-${two(m + 1)}-${two(d)}`), today ? ' today' : '');
        }));
    }
    box.replaceChildren(head, grid, h('div', { class: 'ui-cal-foot' },
      h('button', { type: 'button', class: 'ui-cell', onclick: () => set('') }, 'Clear'),
      h('button', { type: 'button', class: 'ui-cell', onclick: () => set(`${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`) }, 'Today')));
    place();
  };
  draw();
}

function clock(el, anchor)
{
  let [hh, mm] = el.value ? el.value.split(':') : [null, null];
  const set = (value) => { el.value = value; emit(el); };
  const column = (values, current, onPick) => h('div', { class: 'ui-wheel' }, values.map(v => h('button', {
    type: 'button', class: 'ui-option' + (v === current ? ' current' : ''),
    onclick: (e) =>
    {
      for (const b of e.currentTarget.parentNode.children) b.classList.toggle('current', b === e.currentTarget);
      onPick(v);
      set(`${hh}:${mm}`);
    }
  }, v)));
  const minutes = [...new Set([...Array.from({ length: 12 }, (_, i) => two(i * 5)), ...(mm ? [mm] : [])])].sort();
  const box = openPop(anchor, 'ui-clock',
    h('div', { class: 'ui-wheels' },
      column(Array.from({ length: 24 }, (_, i) => two(i)), hh, (v) => { hh = v; mm ??= '00'; }),
      column(minutes, mm, (v) => { mm = v; hh ??= '00'; })),
    h('div', { class: 'ui-cal-foot' },
      h('button', { type: 'button', class: 'ui-cell', onclick: () => { set(''); closePop(); anchor.focus(); } }, 'Clear'),
      h('button', { type: 'button', class: 'ui-cell', onclick: () => { closePop(); anchor.focus(); } }, 'Done')));
  for (const current of box.querySelectorAll('.current')) current.scrollIntoView({ block: 'nearest' });
}

function upgradeWhen(el)
{
  const date = el.type === 'date';
  const draw = (text) =>
  {
    const parsed = date && readDate(el.value);
    text.textContent = parsed ? formatYMD(parsed) : (el.value || (date ? 'Pick date' : 'Pick time'));
    text.classList.toggle('empty', !el.value);
  };
  // the browser's own "please fill this" bubble cannot point at a hidden field
  if (el.required) { el.required = false; el.dataset.required = ''; }
  standIn(el, date ? 'ui-date' : 'ui-time', draw, (anchor) => (date ? calendar : clock)(el, anchor));
  watchValue(el, HTMLInputElement.prototype, ['value'], () => synced.get(el)());
}

document.addEventListener('submit', (e) =>
{
  const missing = e.target.querySelector('input[data-required]');
  if (!missing || missing.value) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  missing.previousElementSibling.click();
}, true);

document.addEventListener('reset', (e) => setTimeout(() => { for (const el of e.target.querySelectorAll('.ui-native')) synced.get(el)?.(); }), true);

// ---- suggestions while typing (replaces <datalist>) ------------------------------------------
function upgradeSuggest(input)
{
  const listId = input.getAttribute('list');
  input.removeAttribute('list');
  input.setAttribute('autocomplete', 'off');
  let picking = false;
  const show = () =>
  {
    const typed = input.value.trim().toLowerCase();
    const all = [...(document.getElementById(listId)?.options || [])].map(o => o.value);
    // a field already holding a full choice offers the others again
    const found = (all.some(v => v.toLowerCase() === typed) ? all : all.filter(v => v.toLowerCase().includes(typed))).slice(0, 50);
    if (!found.length) { if (pop?.anchor === input) closePop(); return; }
    const box = openPop(input, 'ui-list', ...found.map(value => h('button', {
      type: 'button', class: 'ui-option', tabindex: '-1',
      onclick: () => { picking = true; input.value = value; closePop(); emit(input); picking = false; }
    }, value)));
    box.addEventListener('mousedown', (e) => e.preventDefault());   // the field keeps the cursor
  };
  input.addEventListener('focus', show);
  input.addEventListener('click', () => { if (pop?.anchor !== input) show(); });
  input.addEventListener('input', () => { if (!picking) show(); });
  input.addEventListener('blur', () => { if (pop?.anchor === input) closePop(); });
  input.addEventListener('keydown', (e) =>
  {
    if (pop?.anchor !== input) return;
    const items = [...pop.box.querySelectorAll('button')];
    let i = items.findIndex(b => b.classList.contains('current'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
    {
      e.preventDefault();
      i = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((b, n) => b.classList.toggle('current', n === i));
      items[i].scrollIntoView({ block: 'nearest' });
    }
    else if (e.key === 'Enter' && i >= 0) { e.preventDefault(); e.stopPropagation(); items[i].click(); }
  });
}

// ---- upgrade whatever is, or gets, on the page -----------------------------------------------
const KINDS = 'select, input[type="date"], input[type="time"], input[list]';
const done = new WeakSet();

function upgrade(root)
{
  if (root.nodeType !== 1) return;
  for (const el of [root, ...root.querySelectorAll(KINDS)])
  {
    if (!el.matches(KINDS) || done.has(el) || !el.parentNode) continue;
    done.add(el);
    if (el.tagName === 'SELECT') upgradeSelect(el);
    else if (el.hasAttribute('list')) upgradeSuggest(el);
    else upgradeWhen(el);
  }
}

upgrade(document.body);
new MutationObserver((records) =>
{
  for (const r of records) for (const node of r.addedNodes) upgrade(node);
  if (pop && !pop.anchor.isConnected) closePop();
}).observe(document.body, { childList: true, subtree: true });

// ---- confirm and alert -----------------------------------------------------------------------
/** Resolves true only when the action button is pressed; closing any other way is "no". */
export function ask(title, yes = 'Yes')
{
  return new Promise((resolve) =>
  {
    let o;
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); o.close(); } };
    const no = h('button', { type: 'button', class: 'btn btn-outline', onclick: () => o.close() }, 'Cancel');
    const go = h('button', { type: 'button', class: 'btn ' + (/^(Delete|Remove|Discard)$/.test(yes) ? 'btn-danger' : 'btn-primary'), onclick: () => { resolve(true); o.close(); } }, yes);
    o = overlay(title, h('div', { class: 'ui-ask' }, no, go), { onClose: () => { document.removeEventListener('keydown', onKey, true); resolve(false); } });
    o.box.classList.add('ui-ask-overlay');
    document.addEventListener('keydown', onKey, true);
    no.focus();
  });
}

/** True at once for an untouched form, else the person is asked. Call before the person starts typing. */
export function keeper(form, extra = () => '')
{
  const read = () => JSON.stringify([[...form.querySelectorAll('input, textarea, select')].map(e => (/checkbox|radio/.test(e.type) ? e.checked : e.value)), extra()]);
  const start = read();
  return async () => read() === start || ask('Discard changes?', 'Discard');
}

// ---- short messages, optionally with Undo ------------------------------------------------------
let shownNote = null;

function endNote(undone)
{
  const n = shownNote;
  if (!n) return;
  shownNote = null;
  clearTimeout(n.timer);
  n.el.remove();
  if (undone) n.undo?.(); else n.done?.();
}

/** A short message that goes away by itself. `undo` adds a button; `done` runs if it was not pressed. */
export function note(text, { undo, done } = {})
{
  endNote(false);
  const el = h('div', { class: 'ui-note', role: 'status' }, text,
    undo ? h('button', { type: 'button', class: 'ui-undo', onclick: () => endNote(true) }, 'Undo') : null);
  document.body.append(el);
  shownNote = { el, undo, done, timer: setTimeout(() => endNote(false), undo ? 6000 : 3500) };
}

/** Something is still held back until its message ends. */
export const holding = () => !!shownNote?.done;
/** Lets it go through now (something else is being saved, or the page is being left). */
export function commit() { if (holding()) endNote(false); }
