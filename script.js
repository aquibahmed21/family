import { hydratePictures, pictureUrl, uploadPicture, isPictureId } from './photos.js';
import { serverFetch, api, showLogin, familyPath, localKey, currentFamily, canWrite, uiRole, mountAccountUI, getSession, adoptSharedFamily, forgetMissingFamily, CHOOSE_FAMILY, esc } from './session.js';
import { createSync, tidy } from './sync.js';
import { ask, note, keeper, commit, holding } from './controls.js';
import './tip.js';
import { openMovie } from './movie.js';
import { openPoster } from './poster.js';
import { loadFeatures, openFeatures } from './features.js';
import { initBack, reload } from './back.js';
import { setFamilyDoc, applySettings, effective, formatYMD, featureOn, VIEW_FEATURES } from './settings.js';
import { initExtras, openPerson, renderOverview, openSettings, openBulkAdd, openChecks, askDuplicate, openConflicts, renderSoon } from './extras.js';

// Global variables
let data = null;
let expandState = {};
applySettings();
let currentView = (() => { const sv = effective('startView'); return sv === 'last' || sv === 'default' ? (localStorage.getItem('view') || 'tree') : sv; })();
if (currentView === 'families') currentView = 'relations'; // renamed view

// Initialize the application
document.addEventListener('DOMContentLoaded', async function ()
{
  document.querySelector(".container").setAttribute("data-view", currentView);
  initBack(currentView);
  // Wire up search and filters once DOM is ready
  setupSearchAndFilters();
  document.getElementById('displayBtn')?.addEventListener('click', () => openSettings());
  const featuresBtn = document.getElementById('featuresBtn');
  if (featuresBtn) { featuresBtn.hidden = !['admin', 'root'].includes(getSession()?.role) || !currentFamily(); featuresBtn.onclick = () => openFeatures(); }

  // Nobody has to sign in: the site opens read-only. A saved sign-in (valid for 3 days) keeps its role.
  const params = new URLSearchParams(location.search);
  adoptSharedFamily(params.get('family'));
  const signedIn = !!getSession();
  // an invite link opens the sign-in box with the family and name filled in (never the PIN)
  const invited = !signedIn && params.has('signin') ? { name: params.get('name') || '' } : null;
  if (params.has('signin')) history.replaceState(history.state, '', location.pathname);
  const container = document.querySelector(".container");
  container.setAttribute("role", uiRole());
  if (!signedIn) container.setAttribute("data-public", "");
  mountAccountUI();
  if (invited) showLogin('', invited);
  if (!currentFamily())
  {
    // No family chosen yet (a first-time visitor, or root): pick one
    showNoFamily();
    return;
  }
  loadFamilyTree();
});

/** Inline empty state (no popup). The header already has Sign in and Choose a family. */
function showNoFamily()
{
  document.documentElement.dataset.empty = '';
  const ls = document.getElementById('loadingState');
  ls.style.display = '';
  ls.innerHTML = `<div class="no-family"><i class="fas fa-circle-info"></i><p><strong>No family</strong></p></div>`;
}

// Signed-in viewers see people as "Private"; the public read-only view (names and gender only) shows names
function maskNames(role)
{
  return false;
}

function getCurrentRole()
{
  return document.querySelector('.container')?.getAttribute('role') || 'reader';
}

// Switch between tree / compact / list views
let filterByStat = null;    // set once the search panel is wired

function setView(view)
{
  if (!featureOn(VIEW_FEATURES[view])) view = 'tree';
  currentView = view;
  localStorage.setItem('view', view);
  if (view === 'tree') queueMicrotask(renderSoon);
  document.querySelector('.container').setAttribute('data-view', view);

  document.querySelectorAll('.view-btn').forEach(btn =>
  {
    const active = btn.dataset.view === view;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  if (data)
  {
    applyViewVisibility();
    if (view === 'tree' && treeKey() !== treeShows) renderTree();
  }
}

// Show the correct content pane for the current view
const VIEW_PANES = {
  tree: ['treeContent', 'block'],
  list: ['listContent', 'block'],
  diagram: ['diagramContent', 'block'],
  relations: ['relationsContent', 'block'],
  columns: ['columnsContent', 'block'],
  overview: ['overviewContent', 'block']
};

let lastShownView = null;

function applyViewVisibility()
{
  delete document.documentElement.dataset.empty;
  setFamilyDoc(data); applySettings();
  if (!featureOn(VIEW_FEATURES[currentView])) { setView('tree'); return; }
  queueMicrotask(renderPinnedBar);
  document.querySelectorAll('.view-btn').forEach(btn =>
  {
    const active = btn.dataset.view === currentView;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const changed = lastShownView !== currentView;
  Object.entries(VIEW_PANES).forEach(([view, [id, display]]) =>
  {
    const pane = document.getElementById(id);
    if (!pane) return;
    pane.style.display = currentView === view ? display : 'none';
    // Short fade-and-rise when a different view comes in (not on every refresh of the same view).
    // A CSS animation restarts by itself when a pane comes back from display:none, so nothing here
    // forces a layout of the old content just before it is redrawn.
    if (changed) pane.classList.toggle('pane-enter', currentView === view && lastShownView !== null);
  });
  lastShownView = currentView;

  if (currentView === 'list') renderListView();
  else if (currentView === 'diagram') renderDiagramView();
  else if (currentView === 'relations') renderRelationsView();
  else if (currentView === 'columns') renderColumnsView();
  else if (currentView === 'overview') renderOverview();
}

// Whether the current role may see this member at all
function canSee(member, role = getCurrentRole())
{
  return true;
}

function safeGetByPath(path)
{
  try { return getByPath(path) || null; } catch (e) { return null; }
}

// Render the flat, indented list view of every member
let listSort = 'family';
const LIST_SORTS = [
  { key: 'family', label: 'Family order', icon: 'fa-sitemap' },
  { key: 'generation', label: 'Generation', icon: 'fa-layer-group' },
  { key: 'name', label: 'Name A–Z', icon: 'fa-arrow-down-a-z' },
  { key: 'serial', label: 'Serial', icon: 'fa-hashtag' }
];

// Age in whole years, up to the date of death when there is one
function ageOf(m)
{
  const born = new Date(m.dob);
  if (!m.dob || isNaN(born)) return null;
  const end = m.dod && !isNaN(new Date(m.dod)) ? new Date(m.dod) : new Date();
  let age = end.getFullYear() - born.getFullYear();
  if (end.getMonth() < born.getMonth() || (end.getMonth() === born.getMonth() && end.getDate() < born.getDate())) age--;
  return age >= 0 && age < 130 ? age : null;
}

// Render the people directory: one card per member, with relatives named inline
function renderListView()
{
  const listEl = document.getElementById('listContent');
  if (!listEl) return;

  const role = getCurrentRole();
  let members = collectMembers().filter(m =>
  {
    return true;
  });

  if (listSort === 'name') members.sort((a, b) => (a.name || '~').localeCompare(b.name || '~'));
  else if (listSort === 'serial') members.sort((a, b) => (a.serial ?? Infinity) - (b.serial ?? Infinity));
  else if (listSort === 'generation') members = members.map((m, i) => [m, i]).sort((a, b) => a[0].generation - b[0].generation || a[1] - b[1]).map(p => p[0]);

  const card = (m) =>
  {
    const displayName = maskNames(role) ? 'Private' : (m.name || 'Unnamed');
    const initial = maskNames(role) ? '?' : displayName.trim().charAt(0).toUpperCase();
    const age = ageOf(m);
    const chips = [];
    if (m.maritalStatus) chips.push(`<span class="result-tag">${esc(m.maritalStatus)}</span>`);
    if (true)
    {
      const dead = isDeceasedMember(m);
      chips.push(`<span class="result-tag life ${dead ? 'deceased' : 'alive'}"><i class="fas fa-${dead ? 'dove' : 'seedling'}"></i> ${dead ? 'Deceased' : 'Alive'}</span>`);
    }
    if (age !== null) chips.push(`<span class="result-tag">${m.dod ? 'Died aged ' + age : age + ' yrs'}</span>`);
    if (m.religion) chips.push(`<span class="result-tag">${esc(m.religion)}</span>`);
    const lines = relationLines(m);
    return `<div class="person-card${m.dod ? ' deceased' : ''}" data-path="${m.path}" tabindex="0">
      <span class="result-avatar ${esc(String(m.gender).toLowerCase())}">${esc(initial)}</span>
      <div class="person-main">
        <div class="person-title"><strong>${esc(displayName)}</strong><small>#${m.serial ?? 'N/A'}</small>${meBadgeHTML(m.path)}</div>
        ${lines.map(l => `<small class="result-rel"><i class="fas ${l.icon}"></i>${l.text}</small>`).join('')}
        ${chips.length ? `<div class="person-chips">${chips.join('')}</div>` : ''}
      </div>
      <div class="person-counts">
        <span title="Spouses"><i class="fas fa-ring"></i>${m.spousesCount}</span>
        <span title="Children"><i class="fas fa-users"></i>${m.childrenCount}</span>
      </div>
    </div>`;
  };

  let body;
  if (listSort === 'generation')
  {
    const groups = {};
    members.forEach(m => (groups[m.generation] = groups[m.generation] || []).push(m));
    body = Object.keys(groups).map(g =>
      `<h3 class="person-group">Generation ${g} <span>${groups[g].length}</span></h3><div class="person-grid">${groups[g].map(card).join('')}</div>`).join('');
  }
  else body = `<div class="person-grid">${members.map(card).join('')}</div>`;

  listEl.innerHTML = `
    <div class="list-bar">
      <span class="list-count">${members.length} ${members.length === 1 ? 'person' : 'people'}</span>
      <div class="list-sorts" role="group" aria-label="Sort people">
        ${LIST_SORTS.map(s => `<button type="button" class="list-sort${s.key === listSort ? ' active' : ''}" data-sort="${s.key}"><i class="fas ${s.icon}"></i> ${s.label}</button>`).join('')}
      </div>
    </div>${body}`;

  const open = (target) =>
  {
    const item = target.closest('.person-card');
    if (!item) return;
    setView('tree');
    navigateToPath(item.getAttribute('data-path'));
  };
  listEl.onclick = (e) =>
  {
    const sort = e.target.closest('.list-sort');
    if (sort)
    {
      listSort = sort.dataset.sort;
      renderListView();
      return;
    }
    open(e.target);
  };
  listEl.onkeydown = (e) => { if (e.key === 'Enter') open(e.target); };
}

// Render the org-chart style diagram view (pure CSS/HTML, no libraries)
let diagramZoom = 1;
let diagramLayout = localStorage.getItem('diagramLayout') === 'horizontal' ? 'horizontal' : 'vertical';

function renderDiagramView()
{
  const el = document.getElementById('diagramContent');
  if (!el || !data || !data.rootPerson) return;

  // Re-rendering on every toggle would otherwise snap the chart back to the top-left
  const prev = el.querySelector('.diagram-scroll');
  const scroll = prev ? { left: prev.scrollLeft, top: prev.scrollTop } : { left: 0, top: 0 };

  const prevRootNode = prev && prev.querySelector('.chart-person');
  const prevRootX = prevRootNode ? prevRootNode.getBoundingClientRect().left - prev.getBoundingClientRect().left : null;

  const people = collectMembers();
  const generations = people.reduce((n, m) => Math.max(n, m.generation), 0);
  const root = getComputedStyle(document.documentElement);
  chartType = { rem: parseFloat(root.fontSize), node: innerWidth <= 480 ? 0.78 : 0.85, font: root.getPropertyValue('--font-body') };

  el.innerHTML = `
    <div class="diagram-bar">
      <div class="diagram-legend">
        <span><i class="legend-dot male"></i>Male</span>
        <span><i class="legend-dot female"></i>Female</span>
        <span><i class="legend-dot deceased"></i>Deceased</span>
        <span class="diagram-stats">${people.length} people · ${generations} generation${generations === 1 ? '' : 's'}</span>
      </div>
      <div class="diagram-tools">
      <div class="diagram-zoom">
        <button type="button" class="diagram-text-btn" data-act="poster" title="Family poster"><i class="fas fa-scroll"></i> Poster</button>
      </div>
      <div class="diagram-zoom" role="group" aria-label="Branches">
        <button type="button" class="diagram-text-btn" data-act="expand" title="Expand all"><i class="fas fa-expand-arrows-alt"></i> Expand all</button>
        <button type="button" class="diagram-text-btn" data-act="collapse" title="Collapse all"><i class="fas fa-compress-arrows-alt"></i> Collapse all</button>
      </div>
      <div class="diagram-zoom" role="group" aria-label="Layout">
        <button type="button" class="diagram-text-btn${diagramLayout === 'vertical' ? ' active' : ''}" data-layout="vertical" title="Top down"><i class="fas fa-arrow-down-long"></i> Top-down</button>
        <button type="button" class="diagram-text-btn${diagramLayout === 'horizontal' ? ' active' : ''}" data-layout="horizontal" title="Left to right"><i class="fas fa-arrow-right-long"></i> Left-right</button>
      </div>
      <div class="diagram-zoom" role="group" aria-label="Zoom">
        <button type="button" class="icon-btn" data-zoom="-" title="Zoom out" aria-label="Zoom out"><i class="fas fa-minus"></i></button>
        <button type="button" class="diagram-zoom-level" data-zoom="reset" title="Reset zoom">${Math.round(diagramZoom * 100)}%</button>
        <button type="button" class="icon-btn" data-zoom="+" title="Zoom in" aria-label="Zoom in"><i class="fas fa-plus"></i></button>
      </div>
      </div>
    </div>
    <div class="diagram-scroll">
      <ul class="chart-tree${diagramLayout === 'horizontal' ? ' horizontal' : ''}" style="zoom:${diagramZoom}">${renderDiagramPerson(data.rootPerson, 'root')}</ul>
    </div>
    <p class="diagram-hint"><i class="fas fa-hand"></i> Drag to pan</p>`;

  const scrollEl = el.querySelector('.diagram-scroll');
  scrollEl.scrollTop = scroll.top;
  // Keep the root person where it was on screen as branches open (a wider tree would otherwise push it
  // off to one side); on first open, centre it
  const rootNode = scrollEl.querySelector('.chart-person');
  if (rootNode)
  {
    const vp = scrollEl.getBoundingClientRect();
    const rootX = rootNode.getBoundingClientRect().left - vp.left;
    const wantX = prevRootX !== null ? prevRootX : (vp.width - rootNode.offsetWidth) / 2;
    scrollEl.scrollLeft = Math.max(0, rootX - wantX);
    // Left-to-right puts the root halfway down the chart, so bring it into view vertically too
    if (!prev && diagramLayout === 'horizontal')
      scrollEl.scrollTop = Math.max(0, rootNode.getBoundingClientRect().top - vp.top - (vp.height - rootNode.offsetHeight) / 2);
  }
  else scrollEl.scrollLeft = scroll.left;

  // Drag-to-pan on empty chart space; a drag must not count as a click on a node
  let drag = null;
  let moved = false;
  scrollEl.onpointerdown = (e) =>
  {
    if (e.button !== 0 || e.target.closest('.chart-node')) return;
    drag = { x: e.clientX, y: e.clientY, left: scrollEl.scrollLeft, top: scrollEl.scrollTop };
    moved = false;
    scrollEl.setPointerCapture(e.pointerId);
    scrollEl.classList.add('panning');
  };
  scrollEl.onpointermove = (e) =>
  {
    if (!drag) return;
    moved = true;
    scrollEl.scrollLeft = drag.left - (e.clientX - drag.x);
    scrollEl.scrollTop = drag.top - (e.clientY - drag.y);
  };
  scrollEl.onpointerup = scrollEl.onpointercancel = () =>
  {
    drag = null;
    scrollEl.classList.remove('panning');
  };

  el.onclick = (e) =>
  {
    const act = e.target.closest('[data-act]');
    if (act)
    {
      if (act.dataset.act === 'poster') openPoster({ doc: () => data, members: collectMembers });
      else if (act.dataset.act === 'expand') expandAll();
      else collapseAll();
      return;
    }
    const layoutBtn = e.target.closest('[data-layout]');
    if (layoutBtn)
    {
      diagramLayout = layoutBtn.dataset.layout;
      localStorage.setItem('diagramLayout', diagramLayout);
      el.querySelector('.diagram-scroll')?.remove();     // a new layout starts centred on the root
      renderDiagramView();
      return;
    }
    const zoomBtn = e.target.closest('[data-zoom]');
    if (zoomBtn)
    {
      const step = zoomBtn.dataset.zoom;
      diagramZoom = step === 'reset' ? 1 : Math.min(1.5, Math.max(0.5, +(diagramZoom + (step === '+' ? 0.1 : -0.1)).toFixed(2)));
      renderDiagramView();
      return;
    }
    const groupNode = e.target.closest('.chart-group');
    if (groupNode)
    {
      toggleDiagramSection(groupNode.dataset.toggle);
      return;
    }
    const personNode = e.target.closest('.chart-person');
    if (personNode && !moved)
    {
      const path = personNode.dataset.path;
      setView('tree');
      navigateToPath(path);
    }
  };
}

// ---------- Shared helpers for the Relations and Columns views ----------
function personInitial(m, role)
{
  return maskNames(role) ? '?' : (m.name || 'U').trim().charAt(0).toUpperCase();
}

function isDeceasedMember(m)
{
  return !!(m.dod && m.dod.trim()) || (m.status || '').toLowerCase() === 'deceased';
}

// Clickable name pill used by the Relations view
function personChip(m, path, role)
{
  const name = maskNames(role) ? 'Private' : (m.name || 'Unnamed');
  const cls = `${m.gender === 'Female' ? 'female' : 'male'}${isDeceasedMember(m) ? ' deceased' : ''}`;
  return `<button type="button" class="person-chip ${cls}" data-path="${path}" title="Open in tree">
    <span class="mini-avatar">${esc(personInitial(m, role))}</span>${esc(name)}<small>#${m.serial ?? 'N/A'}</small></button>`;
}

// ---------- Relations view: how are two people related? ----------
let relA = null;
let relB = null;

// Every visible member as a node with parent / child / spouse links, keyed by path.
// Children recorded under a spouse count as the partner's children too.
function buildRelationGraph(role)
{
  const nodes = new Map();
  const node = (m, path) =>
  {
    if (!nodes.has(path)) nodes.set(path, { m, path, up: [], down: [], spouse: [], sibling: [], cousin: [] });
    return nodes.get(path);
  };
  (function walk(member, path)
  {
    if (!member || !canSee(member, role)) return;
    const me = node(member, path);
    (member.spouses || []).forEach((sp, i) =>
    {
      if (!canSee(sp, role)) return;
      const spPath = `${path}.spouses[${i}]`;
      const s = node(sp, spPath);
      me.spouse.push(spPath);
      s.spouse.push(path);
      (sp.children || []).forEach((ch, k) =>
      {
        if (!canSee(ch, role)) return;
        const chPath = `${spPath}.children[${k}]`;
        const c = node(ch, chPath);
        c.up.push(spPath, path);
        s.down.push(chPath);
        me.down.push(chPath);
        walk(ch, chPath);
      });
    });
    (member.children || []).forEach((ch, i) =>
    {
      if (!canSee(ch, role)) return;
      const chPath = `${path}.children[${i}]`;
      const c = node(ch, chPath);
      c.up.push(path);
      me.down.push(chPath);
      walk(ch, chPath);
    });
  })(data.rootPerson, 'root');

  // Cross-family links become extra edges in the graph
  const idx = getRelationIndex();
  ['spouse', 'sibling', 'cousin'].forEach(type => idx.edges[type].forEach((others, serial) =>
  {
    const a = idx.bySerial.get(serial);
    if (!a || !nodes.has(a.path)) return;
    others.forEach(o =>
    {
      const b = idx.bySerial.get(o);
      if (b && nodes.has(b.path) && !nodes.get(a.path)[type].includes(b.path)) nodes.get(a.path)[type].push(b.path);
    });
  }));
  // A child shared with another parent hangs off both of them
  idx.coChildren.forEach((kids, parentSerial) =>
  {
    const parent = idx.bySerial.get(parentSerial);
    if (!parent || !nodes.has(parent.path)) return;
    kids.forEach(k =>
    {
      const child = idx.bySerial.get(k);
      if (!child || !nodes.has(child.path)) return;
      nodes.get(child.path).up.push(parent.path);
      nodes.get(parent.path).down.push(child.path);
    });
  });
  return nodes;
}

// Shortest chain of people between two paths; each hop records how it was crossed
function findRelationPath(nodes, from, to)
{
  if (!nodes.has(from) || !nodes.has(to)) return null;
  const prev = new Map([[from, null]]);
  const queue = [from];
  while (queue.length)
  {
    const cur = queue.shift();
    if (cur === to) break;
    const n = nodes.get(cur);
    [['up', n.up], ['down', n.down], ['spouse', n.spouse], ['sibling', n.sibling], ['cousin', n.cousin]].forEach(([kind, list]) =>
    {
      list.forEach(next =>
      {
        if (prev.has(next)) return;
        prev.set(next, { from: cur, kind });
        queue.push(next);
      });
    });
  }
  if (!prev.has(to)) return null;
  const chain = [];
  for (let at = to; at; at = prev.get(at)?.from) chain.unshift({ path: at, via: prev.get(at)?.kind || null });
  return chain;
}

// Plain-English name for "B is A's ___" when the path only goes up then down
function bloodTerm(ups, downs, female)
{
  const pick = (m, f) => female ? f : m;
  const great = (n) => n > 0 ? (n === 1 ? 'great-' : `${n}x great-`) : '';
  if (ups === 0 && downs === 0) return 'the same person';
  if (ups === 0) return downs === 1 ? pick('son', 'daughter') : great(downs - 2) + pick('grandson', 'granddaughter');
  if (downs === 0) return ups === 1 ? pick('father', 'mother') : great(ups - 2) + pick('grandfather', 'grandmother');
  if (ups === 1 && downs === 1) return pick('brother', 'sister');
  if (ups === 1) return great(downs - 2) + pick('nephew', 'niece');
  if (downs === 1) return great(ups - 2) + pick('uncle', 'aunt');
  const degree = Math.min(ups, downs) - 1;
  const removed = Math.abs(ups - downs);
  const ord = ['', '1st', '2nd', '3rd'][degree] || `${degree}th`;
  return `${ord} cousin${removed ? ` ${removed}x removed` : ''}`;
}

// The partner of a blood relative: the wife of a grandfather is a grandmother, the husband of an aunt is an uncle, and so on
const PARTNER_TERM = [[/grandfather$/, 'grandmother'], [/grandmother$/, 'grandfather'], [/uncle$/, 'aunt'], [/aunt$/, 'uncle'], [/^brother$/, 'sister-in-law'], [/^sister$/, 'brother-in-law'], [/^son$/, 'daughter-in-law'], [/^daughter$/, 'son-in-law']];

function describeRelation(nodes, chain)
{
  const first = nodes.get(chain[0].path).m;
  const last = nodes.get(chain[chain.length - 1].path).m;
  const nameA = first.name || 'Unnamed';
  const nameB = last.name || 'Unnamed';
  const kinds = chain.slice(1).map(s => s.via);
  if (!kinds.length) return `${nameA} and ${nameB} are the same person.`;

  const lastFemale = last.gender === 'Female';
  const strip = (arr) => arr.filter(k => k !== 'spouse');
  // A sibling link is "up then down"; a cousin link is two ups then two downs
  const expand = (arr) => arr.flatMap(k => k === 'sibling' ? ['up', 'down'] : k === 'cousin' ? ['up', 'up', 'down', 'down'] : [k]);
  const blood = (list, female) =>
  {
    const arr = expand(list);
    const ups = arr.filter(k => k === 'up').length;
    const downs = arr.filter(k => k === 'down').length;
    const ordered = arr.map(k => k + ',').join('').match(/^(up,)*(down,)*$/);
    return ordered ? bloodTerm(ups, downs, female) : null;
  };

  // In-laws: the spouse's parent, a child's spouse, the spouse's sibling or a sibling's spouse
  const steps = expand(kinds).join(',');
  const inLaw = { 'spouse,up': lastFemale ? 'mother-in-law' : 'father-in-law', 'down,spouse': lastFemale ? 'daughter-in-law' : 'son-in-law',
    'spouse,up,down': lastFemale ? 'sister-in-law' : 'brother-in-law', 'up,down,spouse': lastFemale ? 'sister-in-law' : 'brother-in-law' }[steps];
  if (inLaw) return `${nameB} is ${nameA}'s ${inLaw}.`;

  const spouseSteps = kinds.filter(k => k === 'spouse').length;
  if (kinds.length === 2 && spouseSteps === 2)
  {
    const shared = nodes.get(chain[1].path).m;
    return `${nameA} and ${nameB} are both married to ${shared.name || 'Unnamed'}.`;
  }
  if (spouseSteps === 0)
  {
    let term = blood(kinds, lastFemale);
    if (term)
    {
      // Which side of the family: the first step up goes through the father or the mother
      if (kinds[0] === 'up' && /uncle|aunt|grand(father|mother)|cousin/.test(term))
      {
        const viaMother = nodes.get(chain[1].path).m.gender === 'Female';
        term = /cousin/.test(term) ? `${term} (${viaMother ? "mother's" : "father's"} side)` : `${viaMother ? 'maternal' : 'paternal'} ${term}`;
      }
      return `${nameB} is ${nameA}'s ${term}.`;
    }
  }
  else if (spouseSteps === 1 && kinds.length === 1)
  {
    return `${nameB} is ${nameA}'s ${lastFemale ? 'wife' : 'husband'}.`;
  }
  else if (spouseSteps === 1 && kinds[kinds.length - 1] === 'spouse')
  {
    // B is the partner of one of A's blood relatives
    const relative = nodes.get(chain[chain.length - 2].path).m;
    let term = blood(strip(kinds), relative.gender === 'Female');
    if (term)
    {
      if (relative.gender !== last.gender)
      {
        const swap = PARTNER_TERM.find(([re]) => re.test(term));
        if (swap)
        {
          let mine = term.replace(swap[0], swap[1]);
          if (/uncle$|aunt$/.test(mine)) mine += ' (by marriage)';
          if (kinds[0] === 'up' && /grand|uncle|aunt/.test(mine)) mine = `${nodes.get(chain[1].path).m.gender === 'Female' ? 'maternal' : 'paternal'} ${mine}`;
          return `${nameB} is ${nameA}'s ${mine}.`;
        }
      }
      return `${nameB} is the ${lastFemale ? 'wife' : 'husband'} of ${nameA}'s ${term}, ${relative.name || 'Unnamed'}.`;
    }
  }
  else if (spouseSteps === 1 && kinds[0] === 'spouse')
  {
    // B is a blood relative of A's partner
    const partner = nodes.get(chain[1].path).m;
    const term = blood(strip(kinds), lastFemale);
    if (term) return `${nameB} is the ${term} of ${nameA}'s ${partner.gender === 'Female' ? 'wife' : 'husband'}, ${partner.name || 'Unnamed'}.`;
  }
  return `${nameB} is related to ${nameA} through ${chain.length - 2} other ${chain.length === 3 ? 'person' : 'people'}, including marriage.`;
}

function renderRelationsView()
{
  const el = document.getElementById('relationsContent');
  if (!el || !data || !data.rootPerson) return;
  const role = getCurrentRole();

  const nodes = buildRelationGraph(role);
  const label = (n) => `${n.m.name || 'Unnamed'} #${n.m.serial ?? 'N/A'}`;
  const byLabel = new Map([...nodes.values()].map(n => [label(n), n.path]));
  const textOf = (path) => (path && nodes.has(path) ? label(nodes.get(path)) : '');
  if (!relA) { const mp = meContext().mePath; if (mp && nodes.has(mp)) relA = mp; }
  if (relA && !nodes.has(relA)) relA = null;
  if (relB && !nodes.has(relB)) relB = null;

  const chain = relA && relB ? findRelationPath(nodes, relA, relB) : null;
  const hop = { up: 'child of', down: 'parent of', spouse: 'married to', sibling: 'sibling of', cousin: 'cousin of' };

  let result = '<p class="col-empty">Pick two people</p>';
  if (relA && relB && !chain) result = '<p class="col-empty">No connection was found between these two people.</p>';
  if (chain)
  {
    const steps = chain.length - 1;
    result = `<div class="rel-summary"><span class="rel-badge"><i class="fas fa-link"></i></span>
        <div class="rel-summary-text"><small>Relationship</small><span>${esc(describeRelation(nodes, chain))}</span></div>
        <span class="rel-steps">${steps} step${steps === 1 ? '' : 's'}</span></div>
      <ol class="rel-chain">${chain.map((s, i) => `<li class="rel-step${i === 0 ? ' first' : ''}${i === chain.length - 1 ? ' last' : ''}">
        ${i ? `<span class="rel-hop"><i class="fas fa-arrow-down-long"></i> ${hop[s.via]}</span>` : ''}
        ${personChip(nodes.get(s.path).m, s.path, role)}</li>`).join('')}</ol>`;
  }

  el.innerHTML = `
    <datalist id="relPeople">${[...byLabel.keys()].map(k => `<option value="${esc(k)}"></option>`).join('')}</datalist>
    <div class="rel-form">
      <label class="field-pill"><span class="rel-cap">From</span>
        <input id="relA" list="relPeople" placeholder="First person" value="${esc(textOf(relA))}" autocomplete="off"></label>
      <button type="button" class="icon-btn" id="relSwap" title="Swap people" aria-label="Swap people"><i class="fas fa-right-left"></i></button>
      <label class="field-pill"><span class="rel-cap">To</span>
        <input id="relB" list="relPeople" placeholder="Second person" value="${esc(textOf(relB))}" autocomplete="off"></label>
    </div>
    <div class="rel-result">${result}</div>`;

  const bind = (id, set) => el.querySelector(id).addEventListener('change', (e) =>
  {
    const typed = e.target.value.trim();
    set(byLabel.get(typed) || null);
    renderRelationsView();
  });
  bind('#relA', (p) => { relA = p; });
  bind('#relB', (p) => { relB = p; });
  el.querySelector('#relSwap').onclick = () => { [relA, relB] = [relB, relA]; renderRelationsView(); };

  el.onclick = (e) =>
  {
    const chip = e.target.closest('.person-chip');
    if (!chip) return;
    setView('tree');
    navigateToPath(chip.dataset.path);
  };
}

// ---------- Columns view: drill down one generation at a time ----------
let columnsSel = ['root'];

function renderColumnsView()
{
  const el = document.getElementById('columnsContent');
  if (!el || !data || !data.rootPerson) return;
  const role = getCurrentRole();

  // Drop any selection that no longer exists (data was reloaded or a member was deleted)
  const valid = [];
  for (const p of columnsSel)
  {
    const m = safeGetByPath(p);
    if (!m || !canSee(m, role)) break;
    valid.push(p);
  }
  columnsSel = valid.length ? valid : ['root'];

  const row = (m, path, selected) =>
  {
    const hasKin = (m.spouses && m.spouses.length) || (m.children && m.children.length);
    const meta = [m.maritalStatus, isDeceasedMember(m) ? 'deceased' : ''].filter(Boolean).join(' · ');
    return `<button type="button" class="col-row${selected ? ' selected' : ''}" data-path="${path}">
      <span class="result-avatar ${m.gender === 'Female' ? 'female' : 'male'}${isDeceasedMember(m) ? ' deceased' : ''}">${esc(personInitial(m, role))}</span>
      <span class="col-text"><strong>${maskNames(role) ? 'Private' : esc(m.name || 'Unnamed')}</strong>${meta ? `<small>${esc(meta)}</small>` : ''}</span>
      <small class="col-serial">#${m.serial ?? 'N/A'}</small>
      ${hasKin ? '<i class="fas fa-chevron-right col-caret"></i>' : ''}
    </button>`;
  };

  const section = (title, icon, parentPath, type, list, selectedPath) =>
  {
    const rows = list.map((m, i) => ({ m, path: `${parentPath}.${type}[${i}]` })).filter(x => canSee(x.m, role));
    if (!rows.length) return '';
    return `<h4 class="col-title"><i class="fas ${icon}"></i> ${title} <span>${rows.length}</span></h4>
      ${rows.map(x => row(x.m, x.path, x.path === selectedPath)).join('')}`;
  };

  const columns = [`<div class="col"><h4 class="col-title"><i class="fas fa-seedling"></i> Family head</h4>${row(data.rootPerson, 'root', columnsSel[0] === 'root')}</div>`];
  columnsSel.forEach((path, i) =>
  {
    const parent = safeGetByPath(path);
    const next = columnsSel[i + 1];
    const body = section('Spouses', 'fa-ring', path, 'spouses', parent.spouses || [], next)
      + section('Children', 'fa-users', path, 'children', parent.children || [], next);
    columns.push(`<div class="col">${body || '<p class="col-empty">No spouses or children recorded.</p>'}</div>`);
  });

  // Profile of the person selected in the last column
  const last = columnsSel[columnsSel.length - 1];
  const p = safeGetByPath(last);
  const age = ageOf({ dob: p.dob || '', dod: p.dod || '' });
  const facts = [
    ['fa-venus-mars', 'Gender', p.gender],
    ['fa-heart', 'Marital status', p.maritalStatus],
    ['fa-pray', 'Religion', p.religion],
    ['fa-calendar-alt', 'Born', formatDate(p.dob) ? formatDate(p.dob) + (age !== null && !p.dod ? ` (${age} yrs)` : '') : ''],
    ['fa-cross', 'Died', formatDate(p.dod) ? formatDate(p.dod) + (age !== null ? ` (aged ${age})` : '') : ''],
    ['fa-phone', 'Phone', p.phone],
    ['fa-envelope', 'Email', p.email],
    ['fa-map-marker-alt', 'Address', p.address]
  ].filter(f => f[2]);
  const profile = `<aside class="col col-profile">
    <div class="profile-head">
      <span class="result-avatar big ${p.gender === 'Female' ? 'female' : 'male'}${isDeceasedMember(p) ? ' deceased' : ''}">${p.image ? `<img class="result-pic" data-picture="${esc(p.image)}" alt=""><span hidden>${esc(personInitial(p, role))}</span>` : esc(personInitial(p, role))}</span>
      <div><strong>${maskNames(role) ? 'Private' : esc(p.name || 'Unnamed')}</strong><small>#${p.serial ?? 'N/A'} · Generation ${(last.match(/\.children\[/g) || []).length + 1}</small></div>
    </div>
    ${facts.map(f => `<div class="profile-fact"><i class="fas ${f[0]}"></i><span><small>${f[1]}</small>${esc(f[2])}</span></div>`).join('')}
    ${p.notes ? `<p class="profile-notes">${esc(p.notes)}</p>` : ''}
    <button type="button" class="btn btn-outline" data-open="${last}"><i class="fas fa-sitemap"></i> Open in tree</button>
  </aside>`;

  const prev = el.querySelector('.columns-scroll');
  el.innerHTML = `<div class="columns-scroll">${columns.join('')}${profile}</div>
    <p class="diagram-hint"><i class="fas fa-hand-pointer"></i> Pick a person</p>`;
  hydratePictures(el);
  const scroller = el.querySelector('.columns-scroll');
  // Keep the newest column in view as the user drills down
  scroller.scrollLeft = prev && prev.scrollLeft ? scroller.scrollWidth : 0;

  el.onclick = (e) =>
  {
    const open = e.target.closest('[data-open]');
    if (open)
    {
      setView('tree');
      navigateToPath(open.dataset.open);
      return;
    }
    const rowEl = e.target.closest('.col-row');
    if (!rowEl) return;
    const path = rowEl.dataset.path;
    // Selecting in column N replaces everything to its right
    const colIndex = [...el.querySelectorAll('.col:not(.col-profile)')].indexOf(rowEl.closest('.col'));
    columnsSel = columnsSel.slice(0, colIndex).concat(path);
    renderColumnsView();
    const s = el.querySelector('.columns-scroll');
    s.scrollTo({ left: s.scrollWidth, behavior: 'smooth' });
  };
}

// Expand/collapse a spouses or children branch within the diagram view
function toggleDiagramSection(sectionPath)
{
  expandState[sectionPath] = !isExpanded(sectionPath);
  renderDiagramView();
}

// Off-screen people are not laid out (see .chart-person), so each one states its width up front
const pen = document.createElement('canvas').getContext('2d');
let chartType = null;

function textWidth(text, size, weight)
{
  pen.font = `${weight} ${size * chartType.rem}px ${chartType.font}`;
  return pen.measureText(text).width;
}

/** A Spouses or Children pill: two icons, three gaps, the label and the padded count. */
function groupWidth(label, icon, count)
{
  return Math.ceil((0.4 + icon + 1.2 + 0.9) * chartType.rem + textWidth(label, 0.78, 600) + textWidth(count, 0.68, 600));
}

function chartWidth(name, meta, serial)
{
  const { rem, node } = chartType, wide = textWidth;
  return Math.ceil(34 + 1.2 * rem + Math.max(wide(name, node, 600), wide(meta, 0.72, 400)) + wide(serial, 0.7, 600));
}

// Build the <li> for one person plus their (possibly collapsed) branches
function renderDiagramPerson(member, path)
{
  const role = getCurrentRole();

  const displayName = maskNames(role) ? 'Private' : (member.name || 'Unnamed');
  const genderClass = member.gender === 'Female' ? 'female' : 'male';

  const branches = [];

  if (member.spouses && member.spouses.length > 0)
  {
    const groupPath = `${path}.spouses`;
    const exp = isExpanded(groupPath);
    const inner = exp ? member.spouses.map((sp, i) => renderDiagramPerson(sp, `${path}.spouses[${i}]`)).join('') : '';
    branches.push(`
      <li>
        <div class="chart-node chart-group spouses" data-toggle="${groupPath}" style="contain-intrinsic-size:auto ${groupWidth('Spouses', 0.75, member.spouses.length)}px auto 18px">
          <i class="fas fa-chevron-right ${exp ? 'expanded' : ''}"></i>
          <i class="fas fa-ring"></i> Spouses <span class="chart-count">${member.spouses.length}</span>
        </div>
        ${inner ? `<ul>${inner}</ul>` : ''}
      </li>`);
  }

  if (member.children && member.children.length > 0)
  {
    const groupPath = `${path}.children`;
    const exp = isExpanded(groupPath);
    const inner = exp ? member.children.map((ch, i) => renderDiagramPerson(ch, `${path}.children[${i}]`)).join('') : '';
    branches.push(`
      <li>
        <div class="chart-node chart-group children" data-toggle="${groupPath}" style="contain-intrinsic-size:auto ${groupWidth('Children', 0.94, member.children.length)}px auto 18px">
          <i class="fas fa-chevron-right ${exp ? 'expanded' : ''}"></i>
          <i class="fas fa-users"></i> Children <span class="chart-count">${member.children.length}</span>
        </div>
        ${inner ? `<ul>${inner}</ul>` : ''}
      </li>`);
  }

  const isDeceased = !!(member.dod && member.dod.trim()) || (member.status || '').toLowerCase() === 'deceased';
  const initial = maskNames(role) ? '?' : displayName.trim().charAt(0).toUpperCase();
  const age = ageOf({ dob: member.dob || '', dod: member.dod || '' });
  const meta = [
    member.maritalStatus,
    age !== null ? (isDeceased ? `died aged ${age}` : `${age} yrs`) : (isDeceased ? 'deceased' : '')
  ].filter(Boolean);

  return `
    <li>
      <div class="chart-node chart-person ${genderClass}${isDeceased ? ' deceased' : ''}" data-path="${path}" title="${esc(displayName)} · #${member.serial ?? 'N/A'}" style="contain-intrinsic-size:auto ${chartWidth(displayName, meta.join(' · '), `#${member.serial ?? 'N/A'}`)}px auto 34px">
        <span class="chart-avatar">${esc(initial)}</span>
        <span class="chart-text">
          <span class="chart-name">${esc(displayName)}</span>
          ${meta.length ? `<span class="chart-meta">${esc(meta.join(' · '))}</span>` : ''}
        </span>
        <span class="chart-serial">#${member.serial ?? 'N/A'}</span>
      </div>
      ${branches.length ? `<ul>${branches.join('')}</ul>` : ''}
    </li>`;
}

// Draws the tree held in `data`
function showTree()
{
  document.getElementById('loadingState').style.display = 'none';
  applyViewVisibility();
  initialTree();
  document.querySelector("#lastUpdated").textContent = GetDisplayTime(data.date ?? 0);
  afterTreeLoaded();
}

// An empty family: a writer may add the first person, or bring back the copy this browser kept
function offerStartTree(serverDoc)
{
  const box = document.getElementById('loadingState');
  const offer = (icon, label, fn) =>
  {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-primary';
    btn.style.marginTop = '.5rem';
    btn.innerHTML = `<i class="fas fa-${icon}"></i> ${label}`;
    btn.addEventListener('click', fn);
    box.append(btn);
  };
  offer('plus', 'Start tree', () =>
  {
    data = { ...serverDoc, familyName: serverDoc.familyName || localStorage.getItem('fam_family_name') || '', rootPerson: { serial: 1, name: '', spouses: [], children: [] }, date: Date.now() };
    startingTree = true;
    showTree();
    showModal('edit', 'root');
  });
  let kept = null;
  try { kept = JSON.parse(localStorage.getItem(oldKey())); } catch (e) { /* none */ }
  if (kept?.rootPerson) offer('clock-rotate-left', 'Use saved copy', () => { data = kept; showTree(); uploadDataToServer(true); });
}
let startingTree = false;
const oldKey = () => localKey() + ':old';

// Takes the whole tree away (the server keeps the version in its history)
async function deleteTree()
{
  const { rootPerson, ...rest } = data;
  await saving;
  await api(familyPath() + '?base=' + serverDate, 'POST', { ...rest, date: Date.now() });
  localStorage.removeItem(localKey());
  localStorage.removeItem(oldKey());
  reload();
}

// Load family tree data
function loadFamilyTree()
{
  data = tidy(retrieveJsonLocally());
  if (data && !data.rootPerson) data = null;
  if (data)
  {
    serverDate = data.date || 0;
    showTree();
    if (canWrite()) sync.reset(data);
  }
  serverFetch(familyPath())
    .then(response =>
    {
      if (response.status === 404 && forgetMissingFamily())
      {
        // The saved or shared family does not exist: drop it and let the visitor pick another.
        history.replaceState(history.state, '', location.pathname);
        showNoFamily();
        return null;
      }
      if (!response.ok) throw new Error(response.status === 404 ? 'family "' + currentFamily() + '" does not exist on the server yet' : 'server answered ' + response.status);
      return response.json();
    })
    .then(json =>
    {
      if (json === null) return;
      tidy(json);
      serverDate = json?.date || 0;
      if (json?.closed)
      {
        localStorage.removeItem(localKey());
        document.documentElement.dataset.empty = '';
        document.getElementById('loadingState').innerHTML = '<div class="no-family"><i class="fas fa-lock"></i><p><strong>Sign in</strong></p></div>';
        return;
      }
      if (!json || !json.rootPerson)
      {
        // The tree was removed on the server. Keep this browser's copy aside; never upload it by itself.
        if (data && data.rootPerson)
        {
          localStorage.setItem(oldKey(), JSON.stringify(data));
          localStorage.removeItem(localKey());
          reload();
          return;
        }
        document.getElementById('loadingState').innerHTML = `
            <i class="fas fa-circle-info" style="color: var(--warning-color); margin-right: 0.5rem;"></i>
            No tree yet
          `;
        if (canWrite() && uiRole() !== 'writer') offerStartTree(json || {});
        return;
      }
      if (isUpdateRequired(json) || (!data && json))
      {
        data = json;
        storeJsonLocally(data);
        showTree();
        if (canWrite()) sync.reset(data);
      }
      else
      {
        document.getElementById('loadingState').innerHTML = `
            <i class="fas fa-exclamation-triangle" style="color: var(--warning-color); margin-right: 0.5rem;"></i>
            Failed to load family tree: data not available
          `;
      }
    })
    .catch(err =>
    {
      document.getElementById('loadingState').innerHTML = `
            <i class="fas fa-exclamation-triangle" style="color: var(--warning-color); margin-right: 0.5rem;"></i>
            Failed to load family tree: ${err.message}
          `;
    });
}

// Runs once, when a tree is first on screen: wires up the extras, opens a shared person, or goes back
// to the person this browser looked at last.
let bootDone = false;
const lastPersonKey = () => 'lastPerson:' + (currentFamily() || '');
const pathBySerial = (serial) => collectMembers().find(m => String(m.serial) === String(serial))?.path || null;

function rememberPerson(path)
{
  const serial = safeGetByPath(path)?.serial;
  if (serial != null) { try { localStorage.setItem(lastPersonKey(), String(serial)); } catch (e) { /* storage blocked */ } }
}

function afterTreeLoaded()
{
  if (bootDone) return;
  bootDone = true;
  const features = () => loadFeatures(() =>
  {
    if (!featureOn(VIEW_FEATURES[currentView])) setView('tree');
    else if (currentView === 'overview') renderOverview();
  });
  features();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) features(); });
  document.getElementById('movieBtn').onclick = () => openMovie({
    doc: () => data,
    members: collectMembers,
    person: safeGetByPath,
    me: () => { const s = meSerial(); return s == null || !pathBySerial(s) ? null : { path: pathBySerial(s) }; }
  });
  initExtras({
    person: safeGetByPath,
    members: collectMembers,
    ageOf,
    relationLines,
    openPhotoViewer,
    setView,
    navigate: navigateToPath,
    filterBy: (type, value) => filterByStat?.(type, value),
    isReader: () => getCurrentRole() === 'reader',
    canWrite,
    me: () => { const s = meSerial(); return s == null ? null : { serial: s, path: pathBySerial(s) }; },
    setMe,
    refreshSettings: () => { setFamilyDoc(data); applySettings(); meCache = null; renderTree(); if (currentView !== 'tree') applyViewVisibility(); },
    refreshTerms: () => { meCache = null; renderTree(); if (currentView !== 'tree') applyViewVisibility(); },
    relationTerm: (p) => { const r = relationToMe(p); return r && r.term ? { term: termText(r.term) } : r; },
    canEditPerson: (m) => canWrite() && !isLockedPerson(m),
    relation: (a, b) =>
    {
      const nodes = buildRelationGraph(getCurrentRole());
      const chain = findRelationPath(nodes, a, b);
      return chain ? describeRelation(nodes, chain) : null;
    },
    doc: () => data,
    save: () => uploadDataToServer(),
    deleteTree,
    changed: () => { invalidateRelationIndex(); renderTree(); updateStats(); uploadDataToServer(); },
    bulkAdd: bulkAddPeople
  });
  if (currentView === 'overview') renderOverview();
  const params = new URLSearchParams(location.search);
  const shared = params.get('person');
  if (params.has('person') || params.has('family')) history.replaceState(history.state, '', location.pathname);
  if (shared)
  {
    const path = pathBySerial(shared);
    if (path) { setView('tree'); navigateToPath(path); hideBackButton(); openPerson(path); }
    return;
  }
  if (currentView === 'tree')
  {
    let saved = null;
    try { saved = localStorage.getItem(lastPersonKey()); } catch (e) { /* storage blocked */ }
    const path = saved && pathBySerial(saved);
    if (path && path !== 'root' && effective('startPerson') !== 'root') { navigateToPath(path); hideBackButton(); }
  }
}

const hideBackButton = () => { const b = document.getElementById('backToResultsBtn'); if (b) b.style.display = 'none'; };

// Render the complete family tree
// ---------- Focus view: show one person's branch as the root, with a breadcrumb of ancestors ----------
let focusPath = null;

// Only the top of a large tree is built at once; a branch further down is built as it comes near the screen.
let cardBudget = 0;                      // cards still to build straight away
const builtBranches = new Set();         // built on scroll before: built again at once, so a redraw keeps the scroll place
const laterBranches = new Map();         // empty section -> how to fill it
const branchWatcher = new IntersectionObserver(
  (entries) => entries.forEach(e => { if (e.isIntersecting) fillBranch(e.target); }), { rootMargin: '1000px 0px' });

const branchSize = (m) => [...(m.spouses || []), ...(m.children || [])].reduce((n, c) => n + 1 + branchSize(c), 0);

function fillBranch(content)
{
  const later = laterBranches.get(content);
  if (!later) return;
  dropBranch(content);
  builtBranches.add(later.path);
  cardBudget = 20;
  later.build().forEach(el => content.appendChild(el));
}

function dropBranch(content)
{
  laterBranches.delete(content);
  branchWatcher.unobserve(content);
  content.style.minHeight = '';
}

// What the tree on screen was drawn from: coming back to it redraws only when this differs
let treeShows = '';
const treeKey = () => JSON.stringify([data, expandState, focusPath, getCurrentRole()]);

function focusOn(path)
{
  focusPath = path && path !== 'root' ? path : null;
  builtBranches.clear();
  renderTree();
  const c = document.getElementById('treeContent');
  if (c) bringIntoView(c, 'start');
}

// root -> ... -> focused person, each ancestor clickable
function buildFocusBar(path)
{
  const prefixes = ['root'];
  const re = /\.(?:spouses|children)\[\d+\]/g;
  let m, acc = 'root';
  while ((m = re.exec(path.slice(4))) !== null) { acc += m[0]; prefixes.push(acc); }
  const bar = document.createElement('nav');
  bar.className = 'focus-bar';
  bar.setAttribute('aria-label', 'Branch path');
  const crumbs = prefixes.map((p, i) =>
  {
    const mem = safeGetByPath(p);
    const nm = (mem && mem.name ? mem.name : 'Unnamed').split(' ')[0];
    const last = i === prefixes.length - 1;
    return last
      ? `<span class="crumb current" aria-current="page">${esc(nm)}</span>`
      : `<button type="button" class="crumb" onclick="focusOn('${p}')">${esc(nm)}</button><i class="fas fa-chevron-right crumb-sep"></i>`;
  }).join('');
  bar.innerHTML = `<button type="button" class="focus-exit" onclick="focusOn(null)" title="Show full tree"><i class="fas fa-arrow-left"></i><span>Full tree</span></button>
    <div class="crumbs">${crumbs}</div>`;
  return bar;
}

function toggleCardTools(btn)
{
  const card = btn.closest('.member-card');
  const open = card.classList.toggle('tools-open');
  btn.setAttribute('aria-expanded', open);
}

function renderTree()
{
  invalidateRelationIndex();
  queueMicrotask(renderPinnedBar);
  queueMicrotask(renderSoon);
  if (!data || !data.rootPerson) return;

  document.getElementById('familyName').textContent = data.familyName || 'Family Tree';
  const tg = document.querySelector('.tagline'); if (tg) tg.textContent = data.tagline || 'Discover your heritage, preserve your legacy';
  const container = document.getElementById('treeContent');
  container.innerHTML = '';
  branchWatcher.disconnect();
  laterBranches.clear();
  cardBudget = 40;
  let startPath = 'root';
  let startMember = data.rootPerson;
  if (focusPath && focusPath !== 'root')
  {
    const fm = safeGetByPath(focusPath);
    if (fm) { startPath = focusPath; startMember = fm; }
    else focusPath = null;
  }
  if (startPath !== 'root') container.appendChild(buildFocusBar(startPath));
  container.appendChild(renderMember(startMember, null, startPath, 0));
  treeShows = treeKey();

  updateStats();
}

// Show the head count in the header
function updateStats()
{
  const el = document.getElementById('totalMembers');
  if (el) el.textContent = collectMembers().length;
}

// Build a flat list of all members with their paths
function collectMembers()
{
  const results = [];
  const role = getCurrentRole();
  // Relatives hidden from this role in the tree must not leak through their names here
  const visible = (p) => !!p;
  const names = (list) => (list || []).filter(visible).map(p => p.name).filter(Boolean);
  function walk(member, path, owner, relation)
  {
    if (!member) return;
    results.push({
      name: member.name || '',
      serial: member.serial || null,
      gender: member.gender || '',
      maritalStatus: member.maritalStatus || '',
      spousesCount: ((member.spouses && member.spouses.length) || 0) + linkedRelatives(member, 'spouse', role).length,
      childrenCount: ((member.children && member.children.length) || 0) + linkedChildren(member, role).length,
      dob: member.dob || '',
      dod: member.dod || '',
      status: member.status || '',
      religion: member.religion || '',
      address: member.address || '',
      alternateName: member.alternateName || '',
      story: member.story || '',
      generation: (path.match(/\.children\[/g) || []).length + 1,
      // Relatives, so a result can be recognised without opening it
      relation,
      ownerName: visible(owner) && owner.name || '',
      spouseNames: [...names(member.spouses), ...linkedRelatives(member, 'spouse', role).map(r => r.name).filter(Boolean)],
      childNames: [...names(member.children), ...linkedChildren(member, role).map(r => r.name).filter(Boolean)],
      coParentName: (coParentOf(member, role) || {}).name || '',
      siblingNames: linkedRelatives(member, 'sibling', role).map(r => r.name).filter(Boolean),
      cousinNames: linkedRelatives(member, 'cousin', role).map(r => r.name).filter(Boolean),
      path
    });
    if (member.spouses)
    {
      member.spouses.forEach((sp, i) => walk(sp, `${path}.spouses[${i}]`, member, 'spouse'));
    }
    if (member.children)
    {
      member.children.forEach((ch, i) => walk(ch, `${path}.children[${i}]`, member, 'child'));
    }
  }
  if (data && data.rootPerson) walk(data.rootPerson, 'root', null, 'root');
  return results;
}

// Short "who is this" lines for a search result: parent/spouse owner, spouses, children
function relationLines(m)
{
  const lines = [];
  if (m.ownerName)
  {
    const label = m.relation === 'child'
      ? (m.gender === 'Female' ? 'Daughter of' : m.gender === 'Male' ? 'Son of' : 'Child of')
      : (m.gender === 'Female' ? 'Wife of' : m.gender === 'Male' ? 'Husband of' : 'Spouse of');
    lines.push({ icon: m.relation === 'child' ? 'fa-child' : 'fa-ring', text: `${label} <b>${esc(m.ownerName)}</b>${m.coParentName ? ` &amp; <b>${esc(m.coParentName)}</b>` : ''}` });
  }
  const list = (arr) => esc(arr.length > 3 ? `${arr.slice(0, 3).join(', ')} +${arr.length - 3}` : arr.join(', '));
  if (m.spouseNames.length) lines.push({ icon: 'fa-ring', text: `Spouse: <b>${list(m.spouseNames)}</b>` });
  if (m.childNames.length) lines.push({ icon: 'fa-users', text: `Children: <b>${list(m.childNames)}</b>` });
  if (m.siblingNames.length) lines.push({ icon: 'fa-people-arrows', text: `Siblings: <b>${list(m.siblingNames)}</b>` });
  if (m.cousinNames.length) lines.push({ icon: 'fa-people-arrows', text: `Cousins: <b>${list(m.cousinNames)}</b>` });
  return lines;
}

// ---------- Search matching: names, other names, place, religion, years and serials, forgiving small typos ----------
const foldText = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// True when a and b differ by at most `max` single-letter edits
function withinEdits(a, b, max)
{
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++)
  {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++)
    {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** null when the person does not match; otherwise { place } telling whether the place text was what matched. */
function matchQuery(m, q)
{
  const tokens = foldText(q).split(/[\s,]+/).filter(Boolean);
  const nameWords = foldText(`${m.name} ${m.alternateName} ${m.religion}`).split(/[^a-z0-9]+/).filter(Boolean);
  const placeText = foldText(m.address);
  const placeWords = placeText.split(/[^a-z0-9]+/).filter(Boolean);
  const years = [m.dob, m.dod].map(d => (/^(\d{4})/.exec(d || '') || [])[1]).filter(Boolean);
  let place = false;
  for (const t of tokens)
  {
    const bare = t.replace(/^#/, '');
    if (t.startsWith('#') || /^\d+$/.test(t))
    {
      if (m.serial !== null && String(m.serial) === bare) continue;
      if (/^\d{4}$/.test(bare) && years.includes(bare)) continue;
      return null;
    }
    if (nameWords.some(w => w.includes(t))) continue;
    if (placeText.includes(t)) { place = true; continue; }
    if (t.length >= 4)
    {
      const tol = t.length >= 8 ? 2 : 1;
      if (nameWords.some(w => withinEdits(t, w.slice(0, Math.max(t.length, 1)), tol) || withinEdits(t, w, tol))) continue;
      if (placeWords.some(w => withinEdits(t, w, tol))) { place = true; continue; }
    }
    return null;
  }
  return { place };
}

function setupSearchAndFilters()
{
  const input = document.getElementById('searchInput');
  const resultsBox = document.getElementById('searchResults');
  const clearBtn = document.getElementById('clearFiltersBtn');
  const backBtn = document.getElementById('backToResultsBtn');
  const genderSel = document.getElementById('filterGender');
  const maritalSel = document.getElementById('filterMarital');
  const childrenSel = document.getElementById('filterChildren');
  const spousesSel = document.getElementById('filterSpouses');
  const unifiedList = document.getElementById('filterResults');
  if (!input || !unifiedList) return;

  // store last results HTML to restore
  let lastResultsHTML = '';

  function computeAndRenderResults()
  {
    const q = (input.value || '').trim().toLowerCase();
    const gender = genderSel?.value || '';
    const marital = maritalSel?.value || '';
    const children = childrenSel?.value || '';
    const spouses = spousesSel?.value || '';
    const members = collectMembers();
    const filtered = members.filter(m =>
    {
      // filters
      if (gender && m.gender !== gender) return false;
      if (marital && m.maritalStatus !== marital) return false;
      if (children === 'yes' && m.childrenCount <= 0) return false;
      if (children === 'no' && m.childrenCount > 0) return false;
      if (spouses === 'yes' && m.spousesCount <= 0) return false;
      if (spouses === 'no' && m.spousesCount > 0) return false;
      // query: every word must match the name, another name, place, religion, a year or the serial
      if (q)
      {
        const info = matchQuery(m, q);
        if (!info) return false;
        m._place = info.place;
      }
      return true;
    }).slice(0, 300);

    const role = getCurrentRole();
    // Highlight the matched part of a name (plain text only; the name is escaped first)
    const needle = q && !q.startsWith('#') ? q : '';
    const mark = (name) =>
    {
      const safe = esc(name);
      if (!needle) return safe;
      const at = name.toLowerCase().indexOf(needle);
      return at < 0 ? safe : `${esc(name.slice(0, at))}<mark>${esc(name.slice(at, at + needle.length))}</mark>${esc(name.slice(at + needle.length))}`;
    };
    unifiedList.innerHTML = filtered.length ? filtered.map(m =>
    {
      const displayName = maskNames(role) ? 'Private' : (m.name || 'Unnamed');
      const initial = maskNames(role) ? '?' : displayName.trim().charAt(0).toUpperCase();
      const tags = [m.gender, m.maritalStatus].filter(Boolean)
        .map(t => `<span class="result-tag">${esc(t)}</span>`).join('')
        + (`<span class="result-tag life ${isDeceasedMember(m) ? 'deceased' : 'alive'}"><i class="fas fa-${isDeceasedMember(m) ? 'dove' : 'seedling'}"></i> ${isDeceasedMember(m) ? 'Deceased' : 'Alive'}</span>`);
      const lines = relationLines(m);
      if (q && m._place && m.address) lines.unshift({ icon: 'fa-location-dot', text: esc(m.address.length > 60 ? m.address.slice(0, 60) + '…' : m.address) });
      return `<div class="result-item" data-path="${m.path}" tabindex="0">
         <span class="result-avatar ${esc(String(m.gender).toLowerCase())}">${esc(initial)}</span>
         <span class="result-main">
           <strong>${maskNames(role) ? esc(displayName) : mark(displayName)}</strong>
           <small>#${m.serial ?? 'N/A'}</small>${meBadgeHTML(m.path)}
           ${lines.map(l => `<small class="result-rel"><i class="fas ${l.icon}"></i>${l.text}</small>`).join('')}
         </span>
         <span class="result-tags">${tags}</span>
       </div>`;
    }).join('') : '<div class="no-results"><i class="fas fa-magnifying-glass"></i><strong>No one found</strong><span>Try a different name, a #serial, or reset the filters.</span></div>';

    unifiedList.onclick = (e) =>
    {
      const item = e.target.closest('.result-item');
      if (!item) return;
      navigateToPath(item.getAttribute('data-path'));
    };
    unifiedList.onkeydown = (e) =>
    {
      if (e.key !== 'Enter') return;
      const item = e.target.closest('.result-item');
      if (item) navigateToPath(item.getAttribute('data-path'));
    };

    // hide standalone search box results if any
    if (resultsBox)
    {
      resultsBox.style.display = 'none';
      resultsBox.innerHTML = '';
    }
    lastResultsHTML = unifiedList.innerHTML;
    const countEl = document.getElementById('resultsCount');
    if (countEl) countEl.textContent = filtered.length ? `${filtered.length} ${filtered.length === 1 ? 'member' : 'members'}` : '';
  }

  // Search card is collapsed until the user asks for it
  const filterPanel = document.getElementById('filterPanel');
  const searchToggleBtn = document.getElementById('searchToggleBtn');
  const setSearchOpen = (open) =>
  {
    if (!filterPanel || !searchToggleBtn) return;
    filterPanel.hidden = !open;
    searchToggleBtn.setAttribute('aria-expanded', String(open));
    if (open) input.focus();
  };
  searchToggleBtn?.addEventListener('click', () => setSearchOpen(filterPanel.hidden));

  const dataPanel = document.getElementById('dataPanel');
  const dataBtn = document.getElementById('dataBtn');

  // Header menus: one open at a time, closed by outside click or Escape
  const menus = [[dataBtn, dataPanel]].filter(([btn, panel]) => btn && panel);
  const closeMenus = () => menus.forEach(([btn, panel]) =>
  {
    panel.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  });
  menus.forEach(([btn, panel]) => btn.addEventListener('click', () =>
  {
    const open = panel.hidden;
    closeMenus();
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    // Desktop drop-down: slide it sideways if it would leave the screen (phones use a bottom sheet)
    panel.style.left = '';
    if (open && getComputedStyle(panel).position === 'absolute')
    {
      const r = panel.getBoundingClientRect(), room = document.documentElement.clientWidth - 12;
      if (r.right > room) panel.style.left = (room - r.right) + 'px';
    }
  }));
  document.addEventListener('click', (e) =>
  {
    if (!e.target.closest('.insights')) closeMenus();
  });
  document.addEventListener('keydown', (e) =>
  {
    if (e.key === 'Escape') closeMenus();
  });
  dataPanel?.addEventListener('click', () => setTimeout(closeMenus));

  // a tap on a gender or marital count in Overview, Stats lists those people
  filterByStat = (type, value) =>
  {
    if (input) input.value = '';
    if (genderSel) genderSel.value = type === 'gender' ? value : '';
    if (maritalSel) maritalSel.value = type === 'marital' ? value : '';
    if (childrenSel) childrenSel.value = '';
    if (spousesSel) spousesSel.value = '';
    setSearchOpen(true);
    computeAndRenderResults();
    unifiedList.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Debounce using animation frames instead of timeouts
  let rafId = null;
  input.addEventListener('input', () =>
  {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() =>
    {
      computeAndRenderResults();
      rafId = null;
    });
  });

  genderSel?.addEventListener('change', computeAndRenderResults);
  maritalSel?.addEventListener('change', computeAndRenderResults);
  childrenSel?.addEventListener('change', computeAndRenderResults);
  spousesSel?.addEventListener('change', computeAndRenderResults);

  if (clearBtn)
  {
    clearBtn.addEventListener('click', () =>
    {
      if (genderSel) genderSel.value = '';
      if (maritalSel) maritalSel.value = '';
      if (childrenSel) childrenSel.value = '';
      if (spousesSel) spousesSel.value = '';
      if (input) input.value = '';
      unifiedList.innerHTML = '';
      const countEl = document.getElementById('resultsCount');
      if (countEl) countEl.textContent = '';
    });
  }

  const clearSearchBtn = document.getElementById('clearSearchBtn');
  if (clearSearchBtn)
  {
    clearSearchBtn.addEventListener('click', () =>
    {
      if (input) input.value = '';
      input?.focus();
      computeAndRenderResults();
    });
  }

  if (backBtn)
  {
    backBtn.addEventListener('click', () =>
    {
      setSearchOpen(true);
      unifiedList.innerHTML = lastResultsHTML;
      unifiedList.scrollIntoViewIfNeeded();
      backBtn.style.display = 'none';
    });
  }
}

// Expand sections along a path and scroll to the card
// Off-screen cards only have an estimated height (see .member-card in styles.css), so a long smooth
// scroll would miss. Jump there, let the cards around it take their real size, then settle.
async function bringIntoView(el, block)
{
  for (let i = 0; i < 3; i++)
  {
    el.scrollIntoView({ behavior: 'instant', block });
    await new Promise(r => requestAnimationFrame(r));
  }
}

async function navigateToPath(path)
{
  if (!path) return;
  rememberPerson(path);
  const backBtn = document.getElementById('backToResultsBtn');
  if (backBtn) backBtn.style.display = 'inline-flex';
  if (focusPath && !(path === focusPath || path.startsWith(focusPath + '.'))) focusPath = null;
  // Expand required sections for the path by walking ancestor arrays
  const sectionPaths = [];
  let prefix = 'root';
  const regex = /(?:^|\.)((?:spouses|children))\[(\d+)\]/g;
  let m;
  while ((m = regex.exec(path)) !== null)
  {
    const type = m[1];
    const index = m[2];
    sectionPaths.push(`${prefix}.${type}`);
    prefix = `${prefix}.${type}[${index}]`;
  }
  // Ensure sections expansion flags are set
  sectionPaths.forEach(sp => { expandState[sp] = true; });
  // Re-render from root to realize expanded sections
  renderTree();
  // After render, if some sections were not expanded via flags, toggle them
  for (const sp of sectionPaths)
  {
    const id = `section-${sp.replace(/[\[\].]/g, '-')}`;
    const el = document.getElementById(id);
    if (el) fillBranch(el);
    if (el && el.classList.contains('collapsed'))
    {
      toggleSection(sp);
      // wait next frame so DOM updates before proceeding
      await new Promise(r => requestAnimationFrame(r));
    }
  }
  // Scroll to the member card and highlight
  await new Promise(r => requestAnimationFrame(r));
  const card = document.querySelector(`.member-card[data-path="${path}"]`);
  if (card)
  {
    await bringIntoView(card, 'center');
    card.classList.add('highlight');
    card.addEventListener('animationend', () =>
    {
      card.classList.remove('highlight');
    }, { once: true });
  }
}

// ---------- Sibling / cousin links: relations the tree structure cannot express ----------
// Stored as member.links = [{ type: 'spouse' | 'sibling' | 'cousin', serial }] on whichever person the link
// was created from; every lookup reads it in both directions, and sibling groups are transitive.
const LINK_TYPES = { spouse: 'Spouse', sibling: 'Sibling', cousin: 'Cousin' };
const LINK_ICONS = { spouse: 'fa-ring', sibling: 'fa-people-arrows', cousin: 'fa-people-group' };
let relationIndexCache = null;

function invalidateRelationIndex()
{
  relationIndexCache = null;
  branchSerials = null;
  meCache = null;
}

// ---------- "This is me": the person this browser marks as itself, so cards can say "your uncle" ----------
let meCache = null;
const meKey = () => 'me:' + (currentFamily() || '');
function meSerial()
{
  try { const v = localStorage.getItem(meKey()); return v ? Number(v) : null; } catch (e) { return null; }
}

function setMe(serial)
{
  try { if (serial == null) localStorage.removeItem(meKey()); else localStorage.setItem(meKey(), String(serial)); } catch (e) { /* storage blocked */ }
  meCache = null;
  renderTree();
  if (currentView !== 'tree') applyViewVisibility();
}

function meContext()
{
  if (meCache) return meCache;
  const serial = meSerial();
  const mePath = serial != null && data?.rootPerson ? pathBySerial(serial) : null;
  return (meCache = mePath ? { nodes: buildRelationGraph(getCurrentRole()), mePath, terms: new Map() } : { none: true });
}

/** { self: true } for me, { term: 'paternal aunt' } for a relative, otherwise null. */
function relationToMe(path)
{
  const c = meContext();
  if (c.none) return null;
  if (path === c.mePath) return { self: true };
  if (c.terms.has(path)) return c.terms.get(path);
  let out = null;
  const chain = findRelationPath(c.nodes, c.mePath, path);
  if (chain && chain.length > 1)
  {
    const a = c.nodes.get(c.mePath).m.name || 'Unnamed';
    const b = c.nodes.get(path).m.name || 'Unnamed';
    const sentence = describeRelation(c.nodes, chain);
    const prefix = `${b} is ${a}'s `;
    if (sentence.startsWith(prefix)) out = { term: sentence.slice(prefix.length).replace(/\.$/, '') };
  }
  c.terms.set(path, out);
  return out;
}

// Urdu/Hindi family words (Roman letters), used when the Display sheet says so
const LOCAL_TERMS = {
  father: 'abbu', mother: 'ammi', son: 'beta', daughter: 'beti', brother: 'bhai', sister: 'behen', husband: 'shauhar', wife: 'biwi',
  'paternal grandfather': 'dada', 'paternal grandmother': 'dadi', 'maternal grandfather': 'nana', 'maternal grandmother': 'nani',
  'paternal uncle': 'chacha / taya', 'maternal uncle': 'mamu', 'paternal aunt': 'phupho', 'maternal aunt': 'khala',
  'paternal aunt (by marriage)': 'chachi / tayi', 'maternal aunt (by marriage)': 'mami', 'paternal uncle (by marriage)': 'phupha', 'maternal uncle (by marriage)': 'khalu', nephew: 'bhatija / bhanja', niece: 'bhatiji / bhanji', grandson: 'pota / nawasa', granddaughter: 'poti / nawasi',
  'mother-in-law': 'saas', 'father-in-law': 'sasur', 'son-in-law': 'damad', 'daughter-in-law': 'bahu', 'sister-in-law': 'bhabhi / nanad / saali', 'brother-in-law': 'devar / jeth / saala / behnoi',
  uncle: 'chacha / mamu', aunt: 'phupho / khala'
};
const localTermsOn = () => effective('terms') === 'local';
const termText = (term) => (localTermsOn() && LOCAL_TERMS[term]) || term;

const meBadgeHTML = (path) =>
{
  const r = relationToMe(path);
  return r ? `<span class="me-badge${r.self ? ' self' : ''}">${r.self ? 'You' : 'your ' + termText(r.term).replace(/[&<>"]/g, '')}</span>` : '';
};

// ---------- A writer's own family, as the server lists it (it enforces this too) ----------
let branchSerials = null;

function branchSet()
{
  if (uiRole() !== 'writer' || !data) return null;
  return (branchSerials = branchSerials || new Set((data._scope || []).map(Number)));
}
const isLockedPerson = (member) => { const set = branchSet(); return !!set && !set.has(Number(member?.serial)); };

function getRelationIndex()
{
  if (relationIndexCache) return relationIndexCache;
  const bySerial = new Map();
  (function walk(m, path)
  {
    if (!m) return;
    if (m.serial != null) bySerial.set(m.serial, { member: m, path });
    (m.spouses || []).forEach((s, i) => walk(s, `${path}.spouses[${i}]`));
    (m.children || []).forEach((c, i) => walk(c, `${path}.children[${i}]`));
  })(data && data.rootPerson, 'root');

  const edges = { spouse: new Map(), sibling: new Map(), cousin: new Map() };
  const connect = (type, a, b) =>
  {
    // Links to people who were since deleted are simply ignored
    if (a === b || !bySerial.has(a) || !bySerial.has(b)) return;
    [[a, b], [b, a]].forEach(([x, y]) =>
    {
      if (!edges[type].has(x)) edges[type].set(x, new Set());
      edges[type].get(x).add(y);
    });
  };
  bySerial.forEach(({ member }, serial) =>
    (member.links || []).forEach(l => { if (edges[l.type]) connect(l.type, serial, l.serial); }));

  // If A is B's sibling and B is C's, then A and C are siblings too
  const sib = edges.sibling;
  const seen = new Set();
  [...sib.keys()].forEach(start =>
  {
    if (seen.has(start)) return;
    const group = new Set();
    const stack = [start];
    while (stack.length)
    {
      const s = stack.pop();
      if (group.has(s)) continue;
      group.add(s);
      (sib.get(s) || []).forEach(n => stack.push(n));
    }
    group.forEach(s => { seen.add(s); sib.set(s, new Set([...group].filter(x => x !== s))); });
  });

  // Children who belong to two parents: stored under one, pointed at the other via member.coParent
  const coChildren = new Map();
  bySerial.forEach(({ member }, serial) =>
  {
    const cp = member.coParent;
    if (cp == null || cp === serial || !bySerial.has(cp)) return;
    if (!coChildren.has(cp)) coChildren.set(cp, []);
    coChildren.get(cp).push(serial);
  });

  relationIndexCache = { bySerial, edges, coChildren };
  return relationIndexCache;
}

// People linked to this member by the given type that the current role may see
function linkedRelatives(member, type, role = getCurrentRole())
{
  if (!data || member.serial == null) return [];
  const idx = getRelationIndex();
  return [...(idx.edges[type].get(member.serial) || [])]
    .map(serial => ({ serial, ...idx.bySerial.get(serial) }))
    .filter(r => r.member && canSee(r.member, role))
    .map(r => ({ serial: r.serial, name: r.member.name || '', path: r.path, member: r.member }));
}

// Children recorded under their other parent but also belonging to this member
function linkedChildren(member, role = getCurrentRole())
{
  if (!data || member.serial == null) return [];
  const idx = getRelationIndex();
  return (idx.coChildren.get(member.serial) || [])
    .map(serial => ({ serial, ...idx.bySerial.get(serial) }))
    .filter(r => r.member && canSee(r.member, role))
    .map(r => ({ serial: r.serial, name: r.member.name || '', path: r.path, member: r.member }));
}

// The other parent of a child, when one is recorded and visible
function coParentOf(member, role = getCurrentRole())
{
  if (!data || member.coParent == null) return null;
  const hit = getRelationIndex().bySerial.get(member.coParent);
  return hit && hit.member !== member && canSee(hit.member, role) ? { serial: member.coParent, name: hit.member.name || '', path: hit.path } : null;
}

function relativeLinksHTML(member)
{
  const other = coParentOf(member);
  const otherParentRow = other
    ? `<div class="member-links other-parent"><i class="fas fa-user-group"></i><span class="link-label">Other parent</span>
        <button type="button" class="link-chip" data-serial="${other.serial}">${esc(other.name || 'Unnamed')}</button></div>`
    : '';
  return otherParentRow + ['sibling', 'cousin'].map(type =>
  {
    const list = linkedRelatives(member, type);
    if (!list.length) return '';
    return `<div class="member-links"><i class="fas ${LINK_ICONS[type]}"></i>
      <span class="link-label">${LINK_TYPES[type]}${list.length > 1 ? 's' : ''}</span>
      ${list.map(r => `<button type="button" class="link-chip" data-serial="${r.serial}">${esc(r.name || 'Unnamed')}</button>`).join('')}</div>`;
  }).join('');
}

// Every link that touches this person, with enough detail to remove it again
function directLinks(serial)
{
  const idx = getRelationIndex();
  const out = [];
  idx.bySerial.forEach(({ member }, ownerSerial) =>
    (member.links || []).forEach((l, i) =>
    {
      if (!LINK_TYPES[l.type] || !idx.bySerial.has(l.serial)) return;
      if (ownerSerial === serial) out.push({ type: l.type, other: l.serial, owner: ownerSerial });
      else if (l.serial === serial) out.push({ type: l.type, other: ownerSerial, owner: ownerSerial });
    }));
  return out;
}

let linkTarget = null;
let linksChanged = false;

function openLinkModal(path)
{
  const member = getByPath(path);
  if (!member) return;
  if (member.serial == null)
  {
    note('No serial number');
    return;
  }
  linkTarget = member.serial;
  linksChanged = false;
  document.getElementById('linkSubtitle').textContent = member.name || '';
  document.getElementById('linkPerson').value = '';
  renderLinkModal();
  document.getElementById('linkModal').classList.add('show');
  document.getElementById('linkPerson').focus();
}

function renderLinkModal()
{
  const idx = getRelationIndex();
  const role = getCurrentRole();
  const label = (m) => `${m.name || 'Unnamed'} #${m.serial}`;

  document.getElementById('linkPeople').innerHTML = [...idx.bySerial.values()]
    .filter(r => r.member.serial !== linkTarget && canSee(r.member, role))
    .map(r => `<option value="${esc(label(r.member))}"></option>`).join('');

  const rows = directLinks(linkTarget).map(l =>
  {
    const other = idx.bySerial.get(l.other).member;
    return `<div class="link-row"><span class="link-type ${l.type}">${LINK_TYPES[l.type]}</span>
      <span class="link-name">${esc(other.name || 'Unnamed')} <small>#${other.serial}</small></span>
      <button type="button" class="link-remove" data-owner="${l.owner}" data-other="${l.other}" data-type="${l.type}" title="Remove link" aria-label="Remove link"><i class="fas fa-times"></i></button></div>`;
  });
  document.getElementById('linkList').innerHTML = rows.length
    ? rows.join('')
    : '<p class="col-empty">No links yet.</p>';
}

function afterLinkChange()
{
  linksChanged = false;
  uploadDataToServer();
  invalidateRelationIndex();
  renderLinkModal();
  if (currentView === 'tree') renderTree();
}

function addLink()
{
  const input = document.getElementById('linkPerson');
  const type = document.querySelector('#linkModal [name="linkType"]:checked').value;
  const match = input.value.match(/#(\d+)\s*$/);
  const idx = getRelationIndex();
  const other = match && idx.bySerial.get(+match[1]);
  if (!other || other.member.serial === linkTarget)
  {
    input.setCustomValidity('Pick someone from the list');
    input.reportValidity();
    input.setCustomValidity('');
    return;
  }
  const already = directLinks(linkTarget).some(l => l.type === type && l.other === other.member.serial);
  if (!already)
  {
    const me = idx.bySerial.get(linkTarget).member;
    me.links = me.links || [];
    me.links.push({ type, serial: other.member.serial });
    afterLinkChange();
  }
  input.value = '';
  input.focus();
}

function removeLink(owner, other, type)
{
  const idx = getRelationIndex();
  const holder = idx.bySerial.get(owner).member;
  const target = owner === linkTarget ? other : linkTarget;
  holder.links = (holder.links || []).filter(l => !(l.type === type && l.serial === target));
  if (!holder.links.length) delete holder.links;
  afterLinkChange();
}

function closeLinkModal()
{
  document.getElementById('linkModal').classList.remove('show');
  // One upload for the whole session in the dialog
  if (linksChanged)
  {
    linksChanged = false;
    uploadDataToServer();
  }
}

document.getElementById('linkAddBtn').addEventListener('click', addLink);
document.getElementById('linkPerson').addEventListener('keydown', (e) =>
{
  if (e.key === 'Enter')
  {
    e.preventDefault();
    addLink();
  }
});
document.getElementById('linkList').addEventListener('click', (e) =>
{
  const btn = e.target.closest('.link-remove');
  if (btn) removeLink(+btn.dataset.owner, +btn.dataset.other, btn.dataset.type);
});
document.getElementById('linkModal').addEventListener('mousedown', (e) =>
{
  if (e.target.id === 'linkModal') closeLinkModal();
});
document.addEventListener('keydown', (e) =>
{
  if (e.key === 'Escape' && document.getElementById('linkModal').classList.contains('show')) closeLinkModal();
});

// Jump to a linked relative from the chips on a card
document.addEventListener('click', (e) =>
{
  const chip = e.target.closest('.link-chip');
  if (!chip || !data) return;
  const hit = getRelationIndex().bySerial.get(+chip.dataset.serial);
  if (hit) navigateToPath(hit.path);
});

// ---------- Pinned people: personal shortcuts kept in this browser ----------
function readPins()
{
  try { return JSON.parse(localStorage.getItem('pinnedPeople')) || []; } catch (e) { return []; }
}

function isPinned(serial)
{
  return readPins().includes(serial);
}

function togglePin(serial)
{
  const pins = readPins();
  const next = pins.includes(serial) ? pins.filter(s => s !== serial) : [...pins, serial];
  try { localStorage.setItem('pinnedPeople', JSON.stringify(next)); } catch (e) { /* private mode: pins last for this page only */ }
  document.querySelectorAll(`.member-card[data-serial="${serial}"]`).forEach(c => c.classList.toggle('pinned', next.includes(serial)));
  renderPinnedBar();
}

function renderPinnedBar()
{
  const bar = document.getElementById('pinnedBar');
  if (!bar) return;
  const role = getCurrentRole();
  const idx = data && data.rootPerson ? getRelationIndex() : null;
  const people = !idx ? [] : readPins()
    .map(serial => ({ serial, ...idx.bySerial.get(serial) }))
    .filter(p => p.member && canSee(p.member, role));

  bar.hidden = !people.length;
  bar.innerHTML = people.length ? `<span class="pinned-label"><i class="fas fa-thumbtack"></i> Pinned</span>
    ${people.map(p => `<span class="pin-chip ${p.member.gender === 'Female' ? 'female' : 'male'}">
      <button type="button" class="pin-go" data-serial="${p.serial}" title="Go to person">
        <span class="mini-avatar">${esc((p.member.name || '?').trim().charAt(0).toUpperCase())}</span><span class="pin-name">${esc(p.member.name || 'Unnamed')}</span></button>
      <button type="button" class="pin-x" data-pin="${p.serial}" title="Unpin" aria-label="Unpin"><i class="fas fa-times"></i></button></span>`).join('')}` : '';
}

async function goToPinned(serial)
{
  const hit = getRelationIndex().bySerial.get(serial);
  if (!hit) return;
  if (currentView !== 'tree') setView('tree');
  await navigateToPath(hit.path);
  // Not arriving from search results, so there is nothing to go "back" to
  const back = document.getElementById('backToResultsBtn');
  if (back) back.style.display = 'none';
}

document.getElementById('pinnedBar')?.addEventListener('click', (e) =>
{
  const go = e.target.closest('.pin-go');
  if (go) goToPinned(+go.dataset.serial);
  const x = e.target.closest('.pin-x');
  if (x) togglePin(+x.dataset.pin);
});

// Expand or collapse every spouses / children group beneath one person, and redraw just that person
function setBranchExpanded(path, open)
{
  const root = safeGetByPath(path);
  if (!root) return;
  (function walk(m, p)
  {
    if (sectionCount(m, 'spouses') > 0) expandState[`${p}.spouses`] = open;
    if (sectionCount(m, 'children') > 0) expandState[`${p}.children`] = open;
    (m.spouses || []).forEach((s, i) => walk(s, `${p}.spouses[${i}]`));
    (m.children || []).forEach((c, i) => walk(c, `${p}.children[${i}]`));
  })(root, path);
  const old = document.querySelector(`.member-node[data-path="${path}"]`);
  if (!old) return;
  cardBudget = 40;
  old.replaceWith(renderMember(root, null, path, 0));
  treeShows = treeKey();
}

// ---------- Edit mode: change status chips in place ----------

// Who may flip which chip, and the choices each offers
function inlineEditOptions(field)
{
  const role = getCurrentRole();
  switch (field)
  {
    case 'gender': return [['Male', 'Male'], ['Female', 'Female']];
    case 'maritalStatus': return ['Single', 'Married', 'Divorced', 'Widowed', 'Separated'].map(v => [v, v]);
    case 'status': return [['alive', 'Alive'], ['deceased', 'Deceased']];
    default: return [];
  }
}

function canEditInline()
{
  return ['root', 'admin'].includes(getCurrentRole());
}

// Inline changes stay in memory until the user presses Done
let pendingEdits = 0;

function syncEditButton()
{
  const btn = document.getElementById('editModeBtn');
  if (!btn) return;
  const editing = document.querySelector('.container').hasAttribute('data-edit');
  btn.setAttribute('aria-pressed', String(editing));
  btn.classList.toggle('active', editing);
  btn.querySelector('i').className = `fas ${editing ? 'fa-check' : 'fa-pen-to-square'}`;
  btn.querySelector('.btn-label').textContent = editing
    ? (pendingEdits ? `Done (${pendingEdits})` : 'Done')
    : 'Quick edit';
}

function setEditMode(on)
{
  const container = document.querySelector('.container');
  const enabled = on && canEditInline();
  const wasEditing = container.hasAttribute('data-edit');
  container.toggleAttribute('data-edit', enabled);
  if (!enabled) closeChipMenu();

  // Editing happens on tree cards, so lock everything that would navigate away or leave unsaved changes behind
  if (enabled && !wasEditing)
  {
    ['dataPanel', 'filterPanel'].forEach(id => { const el = document.getElementById(id); if (el) el.hidden = true; });
    ['dataBtn', 'searchToggleBtn'].forEach(id => document.getElementById(id)?.setAttribute('aria-expanded', 'false'));
    if (currentView !== 'tree') setView('tree');
  }
  document.querySelectorAll('.view-toggle, .search-toggle, #dataMenu').forEach(el => { el.inert = enabled; });

  // Leaving edit mode is the one moment the batch of changes is uploaded
  if (wasEditing && !enabled && pendingEdits > 0 && canEditInline())
  {
    pendingEdits = 0;
    uploadDataToServer();
  }
  syncEditButton();
}

function closeChipMenu()
{
  const menu = document.getElementById('chipMenu');
  if (menu) menu.hidden = true;
}

function openChipMenu(chip)
{
  const field = chip.dataset.field;
  const path = chip.closest('.member-card')?.dataset.path;
  const options = inlineEditOptions(field);
  if (!path || !options.length) return;

  let menu = document.getElementById('chipMenu');
  if (!menu)
  {
    menu = document.createElement('div');
    menu.id = 'chipMenu';
    menu.className = 'chip-menu';
    menu.setAttribute('role', 'menu');
    document.body.appendChild(menu);
  }
  menu.innerHTML = options.map(([value, label]) =>
    `<button type="button" role="menuitemradio" aria-checked="${value === chip.dataset.value}" class="chip-menu-item${value === chip.dataset.value ? ' current' : ''}" data-value="${value}">${label}</button>`).join('');
  menu.onclick = (e) =>
  {
    const item = e.target.closest('.chip-menu-item');
    if (!item) return;
    closeChipMenu();
    if (item.dataset.value !== chip.dataset.value) applyInlineChange(path, field, item.dataset.value);
  };

  menu.hidden = false;
  const rect = chip.getBoundingClientRect();
  const height = menu.offsetHeight;
  const below = rect.bottom + 6 + height <= window.innerHeight;
  menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${below ? rect.bottom + 6 : rect.top - height - 6}px`;
}

async function applyInlineChange(path, field, value)
{
  invalidateRelationIndex();
  const member = getByPath(path);
  if (!member) return;
  const was = { ...member };

  if (field === 'status')
  {
    // A date of death outranks the status flag, so reviving someone has to clear it
    if (value === 'alive' && member.dod && !await ask('Clear death date?')) return;
    if (value === 'alive') delete member.dod;
  }
  member[field] = value;

  const oldNode = document.querySelector(`.member-node[data-path="${path}"]`);
  if (oldNode) oldNode.replaceWith(renderMember(member, null, path, 0));
  updateStats();
  pendingEdits++;
  uploadDataToServer();      // kept on the device at once, so a closed page loses nothing
  syncEditButton();
  note('Changed', { undo: () =>
  {
    const now = getRelationIndex().bySerial.get(was.serial)?.member;
    if (!now) return;
    for (const k of [field, 'dod']) if (k in was) now[k] = was[k]; else if (k === field) delete now[k];
    redraw();
    uploadDataToServer();
  } });
}

function redraw()
{
  invalidateRelationIndex();
  renderTree();
  if (currentView !== 'tree') applyViewVisibility();
  updateStats();
}

// Rename in place: the name turns into a text box, Enter or blur keeps it, Escape cancels
function startNameEdit(nameEl)
{
  const path = nameEl.closest('.member-card')?.dataset.path;
  const member = path && getByPath(path);
  if (!member) return;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'name-input';
  input.value = member.name || '';
  input.placeholder = 'Full name';
  input.setAttribute('aria-label', 'Full name');
  nameEl.replaceWith(input);
  input.focus();
  input.select();

  let done = false;
  const finish = (commit) =>
  {
    if (done) return;
    done = true;
    const value = input.value.trim();
    // A member needs a name, so an empty box counts as cancelling
    if (commit && value && value !== (member.name || '')) applyInlineChange(path, 'name', value);
    else input.replaceWith(nameEl);
  };
  input.addEventListener('keydown', (e) =>
  {
    if (e.key === 'Enter') finish(true);
    else if (e.key === 'Escape')
    {
      e.stopPropagation();
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));
}

document.addEventListener('click', (e) =>
{
  const chip = e.target.closest('.chip-editable');
  const container = document.querySelector('.container');
  const nameEl = e.target.closest('.member-card:not(.linked-card) .name');
  if (nameEl && container?.hasAttribute('data-edit') && canEditInline())
  {
    closeChipMenu();
    startNameEdit(nameEl);
    return;
  }
  if (chip && !chip.closest('.linked-card') && container?.hasAttribute('data-edit') && canEditInline())
  {
    e.stopPropagation();
    openChipMenu(chip);
    return;
  }
  if (!e.target.closest('#chipMenu')) closeChipMenu();
});

document.addEventListener('keydown', (e) =>
{
  if (e.key === 'Escape') closeChipMenu();
});

window.addEventListener('scroll', closeChipMenu, true);

// Render individual family member
// Generation number (the root is 1) and whether this person married in; the tree's rail shows both
function markGeneration(node, path)
{
  node.dataset.gen = (path.match(/children\[/g) || []).length + 1;
  node.classList.toggle('is-spouse', /spouses\[\d+\]$/.test(path));
}

function renderMember(member, parent, path, level, cardOnly = false)
{
  cardBudget--;
  const node = document.createElement('div');
  node.className = 'member-node';
  node.setAttribute('data-path', path);
  markGeneration(node, path);

  const card = document.createElement('div');
  card.className = 'member-card' + (member.gender == "Female" ? " female" : " male");
  card.setAttribute('data-path', path);
  if (isLockedPerson(member)) card.setAttribute('data-locked', '');
  if (member.mark) card.dataset.mark = member.mark;

  // Determine if member is deceased
  const isDeceased = (member.dod && member.dod.trim() !== '') || (member.status && member.status.toLowerCase() === 'deceased');
  if (isDeceased) card.classList.add('deceased');
  const statusColor = isDeceased ? 'var(--text-muted)' : 'var(--success-color)';

  // Avatar HTML
  const showPics = true;
  const avatarHTML = member.image && showPics
    ? `<img data-picture="${esc(member.image)}" alt="${esc(member.name)}">
           <i class="fas fa-user" hidden></i>`
    : `<i class="fas fa-user"></i>`;
  const photoCount = showPics && Array.isArray(member.photos) ? member.photos.length : 0;

  // Build member details
  const details = [
    { icon: member.gender === 'Female' ? 'venus' : 'mars', label: 'Gender', value: member.gender || 'Not specified', field: 'gender', raw: member.gender || '' },
    { icon: 'heart', label: 'Status', value: member.maritalStatus || 'Not specified', field: 'maritalStatus', raw: member.maritalStatus || '' },
    { icon: 'pray', label: 'Religion', value: member.religion || 'Not specified' },
    // Alive is the default, so it only shows while editing; deceased is always shown
    { icon: isDeceased ? 'dove' : 'seedling', label: 'Life', value: isDeceased ? 'Deceased' : 'Alive', field: 'status', raw: isDeceased ? 'deceased' : 'alive', cls: isDeceased ? '' : 'edit-only' }
  ];

  // visitors get names only and readers no marital status: no rows that would just say "Not specified"
  const session = getSession();
  if (!session) details.splice(1);
  else if (session.role === 'viewer') details.splice(1, 1);

  if (formatDate(member.dob))
    details.push({ icon: 'calendar-alt', label: 'Born', value: formatDate(member.dob) || 'Unknown' });

  if (isDeceased && formatDate(member.dod))
  {
    details.push({ icon: 'cross', label: 'Died', value: formatDate(member.dod) });
  }

  if (member.phone)
    details.push({ icon: 'phone', label: 'Phone', value: member.phone, cls: 'contact-field' });

  if (member.email)
    details.push({ icon: 'envelope', label: 'Email', value: member.email, cls: 'contact-field' });

  const detailsHTML = details.map(detail => `
        <div class="detail-item ${detail.cls || ''}${detail.field ? ' chip-editable' : ''}" value="${esc(detail.value)}"${detail.field ? ` data-field="${detail.field}" data-value="${esc(detail.raw)}"` : ''}>
          <i class="fas fa-${detail.icon}"></i>
          <span>${esc(detail.value)}</span>
        </div>
      `).join('');

  const hasBranch = sectionCount(member, 'spouses') > 0 || sectionCount(member, 'children') > 0;

  // Main card content
  card.innerHTML = `
        <div class="card-header">
          <div class="avatar-container">
            <div class="avatar"${member.image && showPics || photoCount ? ` data-photos-path="${path}"` : ''}>
              ${avatarHTML}
            </div>
            ${session ? `<div class="status-indicator" style="background: ${statusColor};" title="${isDeceased ? 'Deceased' : 'Alive'}"></div>` : ''}
          </div>
          <div class="member-info">
            <div class="member-name">
              <span class="name${member.name ? '' : ' name-empty'}">${esc(member.name)}</span>
              ${member.alternateName ? `<span class="alternate-name">(${esc(member.alternateName)})</span>` : ''}
              <span class="serial-badge">#${esc(member.serial || 'N/A')}</span>
              ${meBadgeHTML(path)}
              <i class="fas fa-thumbtack pinned-star" title="Pinned"></i>
            </div>
            <div class="member-details">
              ${detailsHTML}
              ${photoCount ? `<button type="button" class="photo-chip" data-photos-path="${path}" title="View pictures"><i class="fas fa-images"></i> ${photoCount}</button>` : ''}
            </div>
            ${relativeLinksHTML(member)}
            ${member.address ? `<div class="member-address"><i class="fas fa-map-marker-alt"></i> ${esc(member.address)}</div>` : ''}
            ${member.notes ? `<div class="member-notes"><i class="fas fa-quote-left"></i> ${esc(member.notes)}</div>` : ''}
          </div>
          <div class="card-corner">
            <button type="button" class="corner-btn" onclick="openPerson('${path}')" title="Open profile" aria-label="Open profile"><i class="fas fa-id-card"></i></button>
            ${hasBranch || path !== 'root' ? `<button type="button" class="corner-btn" onclick="focusOn('${path}')" title="Focus branch" aria-label="Focus branch"><i class="fas fa-bullseye"></i></button>` : ''}
            <button type="button" class="corner-btn more-btn" onclick="toggleCardTools(this)" title="More actions" aria-label="More actions" aria-expanded="false"><i class="fas fa-ellipsis"></i></button>
          </div>
          <div class="card-tools">
          <div class="branch-actions">
            ${member.serial != null ? `<button type="button" class="tool-btn pin-btn" onclick="togglePin(${member.serial})" title="Pin to top" aria-label="Pin to top"><i class="fas fa-thumbtack"></i></button>` : ''}
            ${hasBranch ? `<button type="button" class="tool-btn" onclick="setBranchExpanded('${path}', true)" title="Expand below" aria-label="Expand everything below"><i class="fas fa-angles-down"></i></button>
            <button type="button" class="tool-btn" onclick="setBranchExpanded('${path}', false)" title="Collapse below" aria-label="Collapse everything below"><i class="fas fa-angles-up"></i></button>` : ''}
          </div>
          <div class="card-actions">
            <button class="btn btn-success btn-sm" onclick="showModal('spouse', '${path}')" title="Add Spouse" aria-label="Add Spouse">
              <i class="fas fa-ring"></i><span class="btn-label">Add Spouse</span>
            </button>
            <button class="btn btn-primary btn-sm" onclick="showModal('child', '${path}')" title="Add Child" aria-label="Add Child">
              <i class="fas fa-baby"></i><span class="btn-label">Add Child</span>
            </button>
            <button class="btn btn-primary btn-sm btn-link-rel" onclick="openLinkModal('${path}')" title="Link relatives" aria-label="Link relatives">
              <i class="fas fa-people-arrows"></i><span class="btn-label">Link</span>
            </button>
            <button class="btn btn-warning btn-sm" onclick="showModal('edit', '${path}')" title="Edit" aria-label="Edit">
              <i class="fas fa-edit"></i><span class="btn-label">Edit</span>
            </button>
            ${path !== 'root' ? `<button class="btn btn-danger btn-sm" onclick="deleteMember('${path}')" title="${uiRole() === 'writer' ? 'Ask delete' : 'Delete'}" aria-label="${uiRole() === 'writer' ? 'Ask delete' : 'Delete'}"><i class="fas fa-trash"></i><span class="btn-label">${uiRole() === 'writer' ? 'Ask delete' : 'Delete'}</span></button>` : ''}
          </div>
          </div>
        </div>
      `;
  if (member.serial != null)
  {
    card.dataset.serial = member.serial;
    if (isPinned(member.serial)) card.classList.add('pinned');
  }

  node.appendChild(card);
  hydratePictures(card);

  if (cardOnly) return node;

  // Add spouses section (nested spouses plus anyone linked in from another branch)
  if (sectionCount(member, 'spouses') > 0)
  {
    const spousesSection = createSection('spouses', path, member, 'Spouses', 'ring', level);
    node.appendChild(spousesSection);
  }

  // Add children section
  if (sectionCount(member, 'children') > 0)
  {
    const childrenSection = createSection('children', path, member, 'Children', 'users', level);
    node.appendChild(childrenSection);
  }

  return node;
}

// How many entries a Spouses / Children section holds, counting spouses linked in from another branch
function sectionCount(member, type)
{
  const linked = type === 'spouses' ? linkedRelatives(member, 'spouse').length : linkedChildren(member).length;
  return ((member[type] && member[type].length) || 0) + linked;
}

// Everything shown inside a Spouses / Children section
function renderSectionItems(member, memberPath, type, level)
{
  const items = (member[type] || []).map((item, i) => renderMember(item, member, `${memberPath}.${type}[${i}]`, level));
  if (type === 'spouses')
  {
    linkedRelatives(member, 'spouse').forEach(rel => items.push(
      renderLinkedCard(memberPath, rel, `unlinkSpouse(${member.serial}, ${rel.serial})`, 'Remove spouse link', type)));
  }
  else
  {
    linkedChildren(member).forEach(rel => items.push(
      renderLinkedCard(memberPath, rel, `unlinkCoParent(${rel.serial})`, 'Remove parent link', type)));
  }
  return items;
}

// Someone who lives elsewhere in the tree (a linked spouse, or a child shared with another parent):
// a card-only copy that points back to their real place
function renderLinkedCard(ownerPath, rel, unlinkCall, unlinkTitle, section)
{
  const card = renderMember(rel.member, null, rel.path, 0, true).querySelector('.member-card');
  const fakePath = `${ownerPath}~link${rel.serial}`;
  card.dataset.path = fakePath;
  card.dataset.linkedPath = rel.path;
  card.classList.add('linked-card');
  card.querySelector('.branch-actions')?.remove();
  card.querySelector('.card-actions').innerHTML = `
    <button class="btn btn-primary btn-sm btn-link-rel" onclick="navigateToPath('${rel.path}')" title="Open own family" aria-label="Open own family">
      <i class="fas fa-arrow-up-right-from-square"></i></button>
    <button class="btn btn-warning btn-sm btn-link-rel" onclick="${unlinkCall}" title="${unlinkTitle}" aria-label="${unlinkTitle}">
      <i class="fas fa-link-slash"></i></button>`;
  // Seen from the other parent, the child's "other parent" is that very person; name the parent it is recorded under instead
  const otherParentRow = card.querySelector('.other-parent');
  if (otherParentRow)
  {
    const real = safeGetByPath(rel.path.replace(/\.(children|spouses)\[\d+\]$/, ''));
    if (real && real.serial != null && canSee(real))
    {
      otherParentRow.querySelector('.link-label').textContent = 'Parent';
      const chip = otherParentRow.querySelector('.link-chip');
      chip.dataset.serial = real.serial;
      chip.textContent = real.name || 'Unnamed';
    }
    else otherParentRow.remove();
  }
  card.querySelector('.member-name').insertAdjacentHTML('beforeend',
    '<span class="linked-badge" title="Other branch"><i class="fas fa-link"></i> linked</span>');
  const node = document.createElement('div');
  node.className = 'member-node linked-node';
  node.dataset.path = fakePath;
  markGeneration(node, `${ownerPath}.${section}[0]`);     // numbered as the place it is shown
  node.appendChild(card);
  return node;
}

async function unlinkCoParent(childSerial)
{
  if (!await ask('Remove parent link?', 'Remove')) return;
  const hit = getRelationIndex().bySerial.get(childSerial);
  if (!hit) return;
  delete hit.member.coParent;
  invalidateRelationIndex();
  renderTree();
  if (currentView !== 'tree') applyViewVisibility();
  updateStats();
  uploadDataToServer();
}

async function unlinkSpouse(a, b)
{
  if (!await ask('Remove spouse link?', 'Remove')) return;
  const link = directLinks(a).find(l => l.type === 'spouse' && l.other === b);
  if (!link) return;
  const holder = getRelationIndex().bySerial.get(link.owner).member;
  const target = link.owner === a ? b : a;
  holder.links = (holder.links || []).filter(l => !(l.type === 'spouse' && l.serial === target));
  if (!holder.links.length) delete holder.links;
  invalidateRelationIndex();
  renderTree();
  if (currentView !== 'tree') applyViewVisibility();
  updateStats();
  uploadDataToServer();
}

// Create expandable section (spouses/children)
function createSection(type, path, member, title, icon, level)
{
  const section = document.createElement('div');
  section.className = 'tree-connections';

  const sectionPath = `${path}.${type}`;
  const isExp = isExpanded(sectionPath);

  const sectionHeader = document.createElement('div');
  sectionHeader.className = 'section-header';
  sectionHeader.innerHTML = `
        <button type="button" class="toggle-btn ${isExp ? 'expanded' : ''}" aria-expanded="${isExp}" aria-label="Toggle ${title}">
          <i class="fas fa-chevron-right"></i>
        </button>
        <i class="fas fa-${icon}"></i>
        <span class="section-title" mValue="${sectionCount(member, type)}">${title}</span>
        <span class="section-count">${sectionCount(member, type)}</span>
        <span class="section-of">${esc(member.name || '')}</span>
      `;

  sectionHeader.onclick = () => toggleSection(sectionPath);

  const sectionContent = document.createElement('div');
  sectionContent.className = `section-content ${isExp ? 'expanded' : 'collapsed'}`;
  sectionContent.id = `section-${sectionPath.replace(/[\[\].]/g, '-')}`;

  if (isExp)
  {
    const build = () => renderSectionItems(member, path, type, level + 1);
    if (cardBudget > 0 || builtBranches.has(sectionPath)) build().forEach(el => sectionContent.appendChild(el));
    else
    {
      // about as tall as what will stand here, so the scroll bar is honest and branches do not all show at once
      sectionContent.style.minHeight = (member[type] || []).reduce((n, c) => n + 1 + branchSize(c), 0) * 220 + 'px';
      laterBranches.set(sectionContent, { path: sectionPath, build });
      branchWatcher.observe(sectionContent);
    }
  }

  section.appendChild(sectionHeader);
  section.appendChild(sectionContent);

  return section;
}

// Optimized toggle section function
function toggleSection(sectionPath)
{
  const isCurrentlyExpanded = isExpanded(sectionPath);
  expandState[sectionPath] = !isCurrentlyExpanded;

  // Find the specific section content
  const sectionContentId = `section-${sectionPath.replace(/[\[\].]/g, '-')}`;
  const sectionContent = document.getElementById(sectionContentId);
  const toggleBtn = sectionContent.parentElement.querySelector('.toggle-btn');
  const treeConnections = toggleBtn.parentElement;

  if (!isCurrentlyExpanded)
  {
    // Expanding
    toggleBtn.classList.add('expanded');
    toggleBtn.setAttribute('aria-expanded', 'true');
    treeConnections.classList.add('expanded');
    sectionContent.className = 'section-content expanded';

    // Get the data and render items
    const pathParts = sectionPath.split('.');
    const type = pathParts[pathParts.length - 1];
    const memberPath = pathParts.slice(0, -1).join('.');
    const member = getByPath(memberPath);

    // Clear and render items
    dropBranch(sectionContent);
    sectionContent.innerHTML = '';
    cardBudget = 20;
    renderSectionItems(member, memberPath, type, pathParts.length - 1).forEach(el => sectionContent.appendChild(el));
  } else
  {
    // Collapsing
    toggleBtn.classList.remove('expanded');
    toggleBtn.setAttribute('aria-expanded', 'false');
    treeConnections.classList.remove('expanded');
    sectionContent.className = 'section-content collapsed';
    dropBranch(sectionContent);

    // Clear content after transition ends
    const onEnd = () =>
    {
      sectionContent.removeEventListener('transitionend', onEnd);
      if (sectionContent.classList.contains('collapsed'))
      {
        sectionContent.innerHTML = '';
      }
    };
    sectionContent.addEventListener('transitionend', onEnd);
  }
  treeShows = treeKey();      // the screen already shows this
}

// Check if section is expanded
function isExpanded(path)
{
  return expandState[path] !== false; // Default to expanded
}

// Expand all sections
function expandAll()
{
  builtBranches.clear();
  expandState = {};
  renderTree();
  if (currentView === 'diagram') renderDiagramView();
}

// Collapse all sections
const initialTree = () => (effective('startTree') === 'expanded' ? expandAll() : collapseAll());

function collapseAll()
{
  function setAllCollapsed(obj, currentPath)
  {
    if (!obj) return;
    if (sectionCount(obj, 'spouses') > 0)
    {
      expandState[currentPath + '.spouses'] = false;
      (obj.spouses || []).forEach((spouse, i) =>
      {
        setAllCollapsed(spouse, currentPath + `.spouses[${i}]`);
      });
    }
    if (sectionCount(obj, 'children') > 0)
    {
      expandState[currentPath + '.children'] = false;
      (obj.children || []).forEach((child, i) =>
      {
        setAllCollapsed(child, currentPath + `.children[${i}]`);
      });
    }
  }

  setAllCollapsed(data.rootPerson, 'root');
  builtBranches.clear();
  renderTree();
  if (currentView === 'diagram') renderDiagramView();
}

// Show modal for adding/editing members
function setModalTab(name)
{
  document.querySelectorAll('.modal-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.form-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === name));
}

// Keep the header avatar in step with the form
function syncModalPreview()
{
  const form = document.getElementById('memberForm');
  const avatar = document.getElementById('modalAvatar');
  const name = form.elements.name.value.trim();
  if (modalPics.image)
  {
    // Only rebuild when the picture changed, so typing a name does not make it flicker
    if (avatar.querySelector('img')?.dataset.picture !== modalPics.image)
    {
      avatar.innerHTML = `<img class="modal-pic" data-picture="${esc(modalPics.image)}" alt="">`;
      hydratePictures(avatar);
    }
  }
  else
  {
    avatar.textContent = name ? name.charAt(0).toUpperCase() : '';
    if (!name) avatar.innerHTML = '<i class="fas fa-user"></i>';
  }
  avatar.classList.toggle('female', form.elements.gender.value === 'Female');
}

(function setupModalForm()
{
  const form = document.getElementById('memberForm');
  document.querySelector('.modal-tabs').addEventListener('click', (e) =>
  {
    const tab = e.target.closest('.modal-tab');
    if (tab) setModalTab(tab.dataset.tab);
  });
  form.addEventListener('input', syncModalPreview);
  form.addEventListener('change', syncModalPreview);
  // A required field on a hidden tab would otherwise block submit silently
  form.addEventListener('invalid', () =>
  {
    if (form.dataset.source !== 'existing') setModalTab('basics');
  }, true);
  document.getElementById('modal').addEventListener('mousedown', (e) =>
  {
    if (e.target.id === 'modal') closeModal();
  });
})();

// "Other parent" choices for a child: the owner's linked spouses
function prepareCoParent(type, path)
{
  const group = document.getElementById('coParentGroup');
  const select = document.getElementById('coParentSelect');
  let owner = null;
  if (type === 'child') owner = safeGetByPath(path);
  else if (type === 'edit' && /\.children\[\d+\]$/.test(path)) owner = safeGetByPath(path.replace(/\.children\[\d+\]$/, ''));

  const spouses = owner ? linkedRelatives(owner, 'spouse') : [];
  select.innerHTML = '<option value="">Not recorded</option>'
    + spouses.map(s => `<option value="${s.serial}">${esc(s.name || 'Unnamed')} #${s.serial}</option>`).join('');
  group.hidden = !spouses.length;
  // With exactly one linked spouse, a new child most likely belongs to both
  if (type === 'child' && spouses.length === 1) select.value = String(spouses[0].serial);
}

function showModal(type, path)
{
  const modal = document.getElementById('modal');
  const form = document.getElementById('memberForm');
  const title = document.getElementById('modalTitle');
  const subtitle = document.getElementById('modalSubtitle');

  // Reset form
  form.reset();
  document.getElementById('markGroup').hidden = !['admin', 'root'].includes(uiRole());
  prepareCoParent(type, path);
  modalPics = { image: '', photos: [] };

  let member = {};
  if (type === 'edit')
  {
    member = safeGetByPath(path);
    if (!member) return;
    const first = startingTree && !member.name;
    title.textContent = first ? 'Add first person' : 'Edit Family Member';
    subtitle.textContent = first ? 'Start the tree' : member.name || '';
    const addressLabel = document.getElementById('addressLabel');
    if (addressLabel) addressLabel.textContent = 'Address';

    // Populate form with existing data
    Object.keys(member).forEach(key =>
    {
      const input = form.querySelector(`[name="${key}"]`);
      if (["gender", "status", "maritalStatus"].includes(key))
        form.querySelector(`[value="${member[key]}"]`).checked = true;
      else if (input && member[key] !== null && member[key] !== undefined)
        input.value = member[key];
    });
  } else
  {
    title.textContent = type === 'spouse' ? 'Add Spouse' : 'Add Child';
    subtitle.textContent = "";

    // Inherit address from the spouse/parent this member is being added to
    const relative = getByPath(path);
    const addressLabel = document.getElementById('addressLabel');
    if (relative && relative.address)
    {
      form.querySelector('[name="address"]').value = relative.address;
      if (addressLabel) addressLabel.textContent = `Address (same as ${relative.name || 'relative'})`;
    } else if (addressLabel)
    {
      addressLabel.textContent = 'Address';
    }
  }

  modalPics = { image: typeof member.image === 'string' ? member.image : '', photos: Array.isArray(member.photos) ? [...member.photos] : [] };
  form.elements.image.value = modalPics.image;
  renderModalPics();

  // Records with a date of death but no explicit status are deceased
  if (member.dod)
  {
    const deceased = form.querySelector('[name="status"][value="deceased"]');
    if (deceased) deceased.checked = true;
  }

  // Store form context
  form.dataset.type = type;
  form.dataset.path = path;
  setModalTab('basics');
  prepareSpouseSource(type, path);
  syncModalPreview();

  unchanged = keeper(form, () => modalPics);
  modal.classList.add('show');
  requestAnimationFrame(() =>
  {
    const firstInput = form.querySelector('input[name="name"]');
    if (firstInput) firstInput.focus();
  });
}

let unchanged = null;

// The person closing the form (X, Cancel, Escape, outside tap, Back): ask first if they typed anything
async function closeModal()
{
  if (unchanged && !await unchanged()) return;
  hideModal();
}

// Close modal
function hideModal()
{
  unchanged = null;
  // Closing the first-person form without a name leaves no tree: go back to the empty state
  if (startingTree && !data?.rootPerson?.name) { startingTree = false; reload(); return; }
  // a named first person keeps the flag: the save that follows must send the whole tree, and clears it
  document.getElementById('memberForm').dataset.dupOk = '';
  document.getElementById('modal').classList.remove('show');
}

// ---------- Add Spouse: pick someone already in the tree ----------
function setSpouseSource(mode)
{
  const form = document.getElementById('memberForm');
  const existing = mode === 'existing';
  form.dataset.source = mode;
  document.getElementById('spouseSource').querySelectorAll('input').forEach(i => { i.checked = i.value === mode; });
  document.querySelector('.modal-tabs').hidden = existing;
  document.querySelectorAll('.form-panel').forEach(p => p.classList.remove('active'));
  if (existing) document.querySelector('.form-panel[data-panel="existing"]').classList.add('active');
  else setModalTab('basics');
  // A hidden required field would silently block submitting the other mode
  form.elements.name.required = !existing;
  document.getElementById('memberSaveLabel').textContent = existing ? 'Link spouse' : 'Save member';
  if (existing) document.getElementById('existingSpouse').focus();
}

function prepareSpouseSource(type, path)
{
  const isSpouse = type === 'spouse';
  document.getElementById('spouseSource').hidden = !isSpouse;
  if (!isSpouse)
  {
    setSpouseSource('new');
    return;
  }
  const self = getByPath(path);
  const role = getCurrentRole();
  document.getElementById('existingSpousePeople').innerHTML = [...getRelationIndex().bySerial.values()]
    .filter(r => r.member !== self && canSee(r.member, role))
    .map(r => `<option value="${esc(`${r.member.name || 'Unnamed'} #${r.member.serial}`)}"></option>`).join('');
  document.getElementById('existingSpouse').value = '';
  setSpouseSource('new');
}

// Records the marriage as a link, leaving both people where they are in the tree
function addExistingSpouse(path)
{
  const me = getByPath(path);
  const input = document.getElementById('existingSpouse');
  const match = input.value.match(/#(\d+)\s*$/);
  const other = match && getRelationIndex().bySerial.get(+match[1]);
  const complain = (msg) =>
  {
    input.setCustomValidity(msg);
    input.reportValidity();
    input.setCustomValidity('');
  };
  if (!me || me.serial == null) return complain('This member has no serial number yet');
  if (!other || other.member === me) return complain('Pick someone from the list');

  const idx = getRelationIndex();
  const alreadyLinked = directLinks(me.serial).some(l => l.type === 'spouse' && l.other === other.member.serial);
  const alreadyNested = (me.spouses || []).includes(other.member) || (other.member.spouses || []).includes(me);
  if (alreadyLinked || alreadyNested) return complain('They are already recorded as spouses');

  me.links = me.links || [];
  me.links.push({ type: 'spouse', serial: other.member.serial });
  invalidateRelationIndex();
  hideModal();
  renderTree();
  if (currentView !== 'tree') applyViewVisibility();
  updateStats();
  uploadDataToServer();
}

// People already in the tree with this name (or a one-letter typo of it with the same birth date)
function findSameName(name, dob)
{
  const fold = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const want = fold(name);
  if (want.length < 3) return [];
  return collectMembers().filter(m =>
  {
    const have = fold(m.name);
    return have === want || (dob && m.dob === dob && withinEdits(want, have, 2));
  }).slice(0, 4);
}

// Joins an existing person to this one as spouse, without creating anyone new
function linkExistingSpouse(path, serial)
{
  const me = getByPath(path);
  if (!me || me.serial == null) return;
  const already = directLinks(me.serial).some(l => l.type === 'spouse' && l.other === serial);
  if (!already)
  {
    me.links = me.links || [];
    me.links.push({ type: 'spouse', serial });
  }
  invalidateRelationIndex();
  hideModal();
  renderTree();
  if (currentView !== 'tree') applyViewVisibility();
  updateStats();
  uploadDataToServer();
}

document.getElementById('spouseSource').addEventListener('change', (e) =>
{
  if (e.target.name === 'spouseSource') setSpouseSource(e.target.value);
});

// Handle form submission
document.getElementById('memberForm').addEventListener('submit', function (e)
{
  e.preventDefault();

  if (this.dataset.type === 'spouse' && this.dataset.source === 'existing')
  {
    addExistingSpouse(this.dataset.path);
    return;
  }

  // A new spouse or child with a name that is already in the tree: ask before making a copy
  if ((this.dataset.type === 'spouse' || this.dataset.type === 'child') && !this.dataset.dupOk)
  {
    const typed = this.elements.name.value;
    const matches = findSameName(typed, this.elements.dob.value);
    if (matches.length)
    {
      const form = this;
      askDuplicate(this.dataset.type, typed.trim(), matches).then(choice =>
      {
        if (choice === 'new') { form.dataset.dupOk = '1'; form.requestSubmit(); }
        else if (choice && choice.use != null) linkExistingSpouse(form.dataset.path, choice.use);
      });
      return;
    }
  }
  delete this.dataset.dupOk;

  const formData = new FormData(this);
  const memberData = {};

  // Convert form data to object
  for (let [key, value] of formData.entries())
  {
    if (value.trim())
    {
      memberData[key] = value.trim();
    }
  }

  // `required` lets a name of only spaces through, and nothing checks the two dates against each other
  if (!memberData.name) return note('Name needed');
  const today = new Date().toLocaleDateString('en-CA');   // yyyy-mm-dd, local
  if (memberData.dob > today || memberData.dod > today) return note('Future date');
  if (memberData.dob && memberData.dod && memberData.dod < memberData.dob) return note('Death before birth');

  const type = this.dataset.type;
  const path = this.dataset.path;
  if (modalPics.image) memberData.image = modalPics.image; else delete memberData.image;
  if (modalPics.photos.length) memberData.photos = [...modalPics.photos];
  if (memberData.coParent) memberData.coParent = +memberData.coParent;
  let rebuildForCoParent = !!memberData.coParent;

  if (type === 'edit')
  {
    // Edit existing member
    const member = getByPath(path);
    rebuildForCoParent = rebuildForCoParent || member.coParent != null;
    Object.assign(member, memberData);
    // Blank means "none", which the blank-skipping loop above cannot express
    if (!memberData.image) delete member.image;
    if (!memberData.photos) delete member.photos;
    for (const k of ['story', 'anniversary']) if (!memberData[k]) delete member[k];
    if (!memberData.mark && !document.getElementById('markGroup').hidden) delete member.mark;
    // An empty choice means "no other parent", which the blank-skipping loop above cannot express
    if (!memberData.coParent && !document.getElementById('coParentGroup').hidden) delete member.coParent;

    // Re-render just this member card
    const memberCard = document.querySelector(`[data-path="${path}"]`);
    // its branch may not be built yet (opened from another view): then the next draw shows the change
    if (memberCard) memberCard.parentNode.replaceChild(renderMember(member, null, path, 0), memberCard);

  } else
  {
    // Add new member
    memberData.serial = getNextSerial(data.rootPerson) + 1;
    memberData.spouses = [];
    memberData.children = [];

    const parent = getByPath(path);
    if (type === 'spouse')
    {
      parent.spouses = parent.spouses || [];
      parent.spouses.push(memberData);

      // Update the spouses section if it exists and is expanded
      const spousesPath = `${path}.spouses`;
      if (isExpanded(spousesPath))
      {
        const sectionContentId = `section-${spousesPath.replace(/[\[\].]/g, '-')}`;
        const sectionContent = document.getElementById(sectionContentId);
        // a branch not built yet gets the new person along with the others
        if (laterBranches.has(sectionContent)) fillBranch(sectionContent);
        else if (sectionContent)
        {
          const newIndex = parent.spouses.length - 1;
          const newSpouse = renderMember(memberData, parent, `${path}.spouses[${newIndex}]`, path.split('.').length);
          sectionContent.appendChild(newSpouse);
        }
        else
        {
          const spousesSection = createSection('spouses', spousesPath, parent, 'Spouses', 'users', path.split('.').length);
          document.querySelector(`.member-node[data-path="${path}"]`).appendChild(spousesSection);
        }
      }
    }
    else if (type === 'child')
    {
      parent.children = parent.children || [];
      parent.children.push(memberData);

      // Update the children section if it exists and is expanded
      const childrenPath = `${path}.children`;
      if (isExpanded(childrenPath))
      {
        const sectionContentId = `section-${childrenPath.replace(/[\[\].]/g, '-')}`;
        const sectionContent = document.getElementById(sectionContentId);
        // a branch not built yet gets the new person along with the others
        if (laterBranches.has(sectionContent)) fillBranch(sectionContent);
        else if (sectionContent)
        {
          const newIndex = parent.children.length - 1;
          const newChild = renderMember(memberData, parent, `${path}.children[${newIndex}]`, path.split('.').length);
          sectionContent.appendChild(newChild);
        }
        else
        {
          const childrenSection = createSection('children', childrenPath, parent, 'Children', 'users', path.split('.').length);
          document.querySelector(`.member-node[data-path="${path}"]`).appendChild(childrenSection);
        }
      }
    }

    // Update section headers to reflect new counts
    const parentCard = document.querySelector(`[data-path="${path}"]`);
    if (parentCard)
    {
      const sectionHeaders = parentCard.querySelectorAll('.section-title');
      sectionHeaders.forEach(header =>
      {
        const text = header.textContent;
        if (type === 'spouse' && text.includes('Spouses'))
        {
          header.textContent = `Spouses`;
          header.setAttribute("mValue", sectionCount(parent, 'spouses'));
          const count = header.parentElement.querySelector('.section-count');
          if (count) count.textContent = sectionCount(parent, 'spouses');
        } else if (type === 'child' && text.includes('Children'))
        {
          header.textContent = `Children`;
          header.setAttribute("mValue", parent.children.length);
          const count = header.parentElement.querySelector('.section-count');
          if (count) count.textContent = parent.children.length;
        }
      });
    }
  }

  invalidateRelationIndex();
  hideModal();
  // The shared child also has to appear under the other parent
  if (rebuildForCoParent) renderTree();
  updateStats();
  uploadDataToServer();
});

// Adds parsed people (see extras.js parseBulk) under a member, giving each a new serial number
function bulkAddPeople(parentPath, people)
{
  const parent = getByPath(parentPath);
  let next = getNextSerial(data.rootPerson);
  let added = 0;
  const stamp = (n) =>
  {
    n.serial = ++next; added++;
    delete n.asSpouse;
    n.spouses = (n.spouses || []).map(stamp);
    n.children = (n.children || []).map(stamp);
    return n;
  };
  people.forEach(n =>
  {
    const asSpouse = n.asSpouse;
    stamp(n);
    if (asSpouse)
    {
      parent.spouses = parent.spouses || [];
      parent.spouses.push(n);
      if (!parent.maritalStatus || parent.maritalStatus === 'Single') parent.maritalStatus = 'Married';
    }
    else
    {
      parent.children = parent.children || [];
      parent.children.push(n);
    }
  });
  expandState[`${parentPath}.children`] = true;
  expandState[`${parentPath}.spouses`] = true;
  invalidateRelationIndex();
  renderTree();
  updateStats();
  const clashes = sync.conflicts().length;
  // `state` is empty once the server has every change
  return uploadDataToServer().then(() => ({ added, state: sync.conflicts().length > clashes ? 'Not saved' : sync.pending() ? 'Unsent' : '' }));
}

// `serverDate` is the date of the tree the server holds, as this page last saw it. Everyday edits are sent as
// changes and merged there (sync.js); only replacing the whole tree names that date and is refused if it moved.
let serverDate = 0;
let saving = Promise.resolve();

const syncKey = () => `fam_outbox:${currentFamily()}:${getSession()?.role}:${getSession()?.label}`;

const sync = createSync({
  key: syncKey,
  writer: () => uiRole() === 'writer',
  data: () => data,
  post: async (body) =>
  {
    const res = await serverFetch(familyPath() + '/changes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  },
  fetch: async (since) =>
  {
    const res = await serverFetch(familyPath() + '?since=' + since);
    if (res.status !== 200) return null;
    const doc = await res.json();
    return doc?.rootPerson ? doc : null;
  },
  show: (doc) =>
  {
    data = doc;
    serverDate = doc.date || 0;
    storeJsonLocally(doc);
    setFamilyDoc(data);
    invalidateRelationIndex();
    renderTree();
    if (currentView !== 'tree') applyViewVisibility();
    updateStats();
    document.querySelector("#lastUpdated").textContent = GetDisplayTime(data.date ?? 0);
  },
  idle: () => !holding() && !document.querySelector('.modal.show, .auth-overlay, .chip-menu:not([hidden]), .ui-pop, .movie, .container[data-edit]'),
  state: (pending, conflicts) =>
  {
    const chip = document.getElementById('syncChip');
    chip.hidden = !pending && !conflicts.length;
    chip.title = conflicts.length ? 'Resolve clashes' : 'Send changes';
    chip.querySelector('span').textContent = conflicts.length ? `Conflicts ${conflicts.length}` : `Unsent ${pending}`;
    // a new clash is shown at once, when nothing else is open
    if (conflicts.length > clashes && !document.querySelector('.modal.show, .auth-overlay')) setTimeout(showConflicts, 0);
    clashes = conflicts.length;
  },
  queued: () => note('Sent to admin')
});
let clashes = 0;

const showConflicts = () => openConflicts({ list: sync.conflicts, resolve: sync.resolve });
document.getElementById('syncChip').addEventListener('click', () => (sync.conflicts().length ? showConflicts() : sync.flush()));

// other people's changes, and anything still waiting to be sent
function catchUp() { if (canWrite() && data?.rootPerson && bootDone && !document.hidden) sync.refresh(serverDate); }
setInterval(catchUp, 20000);
document.addEventListener('visibilitychange', catchUp);
window.addEventListener('online', catchUp);
window.addEventListener('beforeunload', (e) => { if (sync.unsaved()) e.preventDefault(); });

/** Saves what changed. `whole` replaces the tree instead (import, first person, bringing a copy back). */
function uploadDataToServer(whole)
{
  if (!canWrite()) return saving;      // read-only visitors and viewers never write
  commit();
  if (!whole && !startingTree) return sync.capture();
  startingTree = false;
  data.date = new Date().getTime();
  document.querySelector("#lastUpdated").textContent = GetDisplayTime(data.date);
  const sent = data.date;
  const jsonStr = JSON.stringify(data, null, 2);
  saving = saving.then(async () =>
  {
    const response = await serverFetch(familyPath() + '?base=' + serverDate, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: jsonStr });
    if (response.status === 409)
    {
      localStorage.removeItem(localKey());
      note('Changed, reloading');
      setTimeout(() => reload(), 1500);
      return new Promise(() => {});     // the page is going away: nothing else may be sent
    }
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || response.statusText);
    serverDate = sent;
    localStorage.setItem(localKey(), jsonStr);
    localStorage.removeItem(oldKey());
    sync.reset(JSON.parse(jsonStr));
  }).catch(error => note('Save failed: ' + error.message));
  return saving;
}

// Delete member
async function deleteMember(path)
{
  if (uiRole() === 'writer')
  {
    if (await ask('Ask admin delete?', 'Ask')) sync.capture([{ op: 'delete', serial: getByPath(path).serial }]);
    return;
  }
  invalidateRelationIndex();
  if (!await ask('Delete whole branch?', 'Delete'))
  {
    return;
  }

  commit();      // an earlier delete goes through before this one is held
  const before = JSON.stringify(data), opened = { ...expandState };
  const pathParts = path.split('.');
  const lastPart = pathParts.pop();
  const parentPath = pathParts.join('.');
  const parent = getByPath(parentPath);

  const match = lastPart.match(/(\w+)\[(\d+)\]/);
  if (match)
  {
    const arrayName = match[1];
    const index = parseInt(match[2]);
    if (parent && parent[arrayName])
    {
      parent[arrayName].splice(index, 1);

      // Later siblings shift down one slot, so their expand/collapse state must follow them
      const prefix = `${parentPath}.${arrayName}[`;
      const shifted = {};
      Object.keys(expandState).forEach(key =>
      {
        const hit = key.startsWith(prefix) && key.slice(prefix.length).match(/^(\d+)\](.*)$/);
        if (!hit) { shifted[key] = expandState[key]; return; }
        const i = +hit[1];
        if (i === index) return;
        shifted[`${prefix}${i > index ? i - 1 : i}]${hit[2]}`] = expandState[key];
      });
      expandState = shifted;
    }
  }

  // Re-render so every remaining card's path (used by its buttons) matches the data again
  redraw();
  note('Deleted', {
    undo: () => { data = JSON.parse(before); expandState = opened; setFamilyDoc(data); redraw(); },
    done: () => uploadDataToServer()
  });
}

// leaving the page ends the wait: the delete is kept on this device and sent
document.addEventListener('visibilitychange', () => { if (document.hidden) commit(); });
window.addEventListener('pagehide', commit);

// Get member by path
function getByPath(path)
{
  if (path === 'root') return data.rootPerson;

  let obj = data.rootPerson;
  const regex = /(\w+)\[(\d+)\]/g;
  let match;

  while ((match = regex.exec(path)) !== null)
  {
    const arrayName = match[1];
    const index = parseInt(match[2]);
    obj = obj[arrayName][index];
  }

  return obj;
}

// Get next serial number
function getNextSerial(obj, max = 0)
{
  if (!obj) return max;

  if (obj.serial && obj.serial > max)
  {
    max = obj.serial;
  }

  if (obj.spouses)
  {
    obj.spouses.forEach(spouse =>
    {
      if (spouse.serial && spouse.serial > max)
      {
        max = spouse.serial;
      }
      if (spouse.children)
      {
        spouse.children.forEach(child =>
        {
          max = getNextSerial(child, max);
        });
      }
    });
  }

  if (obj.children)
  {
    obj.children.forEach(child =>
    {
      max = getNextSerial(child, max);
    });
  }

  return max;
}

// Format date for display
function formatDate(dateString)
{
  if (!dateString || dateString.trim() === '') return null;

  try
  {
    const date = new Date(dateString);
    if (!isNaN(date)) return formatYMD({ y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() });
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  } catch (e)
  {
    return dateString; // Return original if parsing fails
  }
}

// Export JSON
async function exportJSON()
{
  if (!data)
  {
    note('No data');
    return;
  }

  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = `${data.familyName || 'family_tree'}.json`;
  document.body.appendChild(a);
  a.click();

  setTimeout(() =>
  {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}

// Import JSON
function importJSON(event)
{
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async function (e)
  {
    try
    {
      const imported = JSON.parse(e.target.result);
      if (imported?.familyName && typeof imported.rootPerson === 'object' && imported.rootPerson && !Array.isArray(imported.rootPerson))
      {
        if (data?.rootPerson && !await ask('Replace tree?', 'Replace')) return;
        data = tidy(imported);
        expandState = {}; // Reset expansion state
        collapseAll();
        uploadDataToServer(true);
        console.log('Family tree imported successfully!');
      } else
      {
        note('Wrong file');
      }
    } catch (err)
    {
      note('Wrong file');
    }
  };
  reader.readAsText(file);

  // Reset file input
  event.target.value = '';
}

// Close modal when clicking overlay
document.getElementById('modal').addEventListener('click', function (e)
{
  if (e.target === this)
  {
    closeModal();
  }
});

// Close modal with Escape key
document.addEventListener('keydown', function (e)
{
  if (e.key === 'Escape' && document.getElementById('modal').classList.contains('show'))
  {
    closeModal();
  }
});


function storeJsonLocally(data)
{
  localStorage.setItem(localKey(), JSON.stringify(data));
}

function retrieveJsonLocally()
{
  const data = localStorage.getItem(localKey());
  if (!data) return null;
  return JSON.parse(data);
}

function isUpdateRequired(data)
{
  const storedData = retrieveJsonLocally();
  if (!storedData) return false;
  return JSON.stringify(storedData) !== JSON.stringify(data);      // the view can change while the date does not
}

function GetDisplayTime(timeSent, includeSeconds = false, Is24Hour = false)
{
  if (timeSent <= 0)
    return "--";

  // Time received/sent
  let dateTimeSent = new Date(timeSent);
  let date = dateTimeSent.getDate();
  let month = dateTimeSent.getMonth();
  let day = dateTimeSent.getDay();
  let dayPart = ["Sun", "Mon", "Tue", "Wed", "Thur", "Fri", "Sat"][day]; // https://stackoverflow.com/q/54741141/514235
  let fullYear = dateTimeSent.getFullYear();

  let hours = dateTimeSent.getHours();
  let hour = hours % 12;
  hour = Is24Hour ? hour ? hour : 12 : hours;
  let am_pm = Is24Hour ? hours >= 12 ? "pm" : "am" : "";
  let minutes = dateTimeSent.getMinutes();
  let seconds = dateTimeSent.getSeconds();
  let actualTime = ("00" + hour).slice(-2) + ":" + ("00" + minutes).slice(-2);
  if (includeSeconds)
  {
    actualTime += ":" + ("00" + seconds).slice(-2);
  }
  let timePart = Is24Hour ? actualTime + " " + am_pm : actualTime;

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let monthName = monthNames[month];
  let dayMonthPart = ("00" + date).slice(-2) + "-" + monthName;

  // Today's date
  let today = new Date();
  let todayFullYear = today.getFullYear();
  let todayMonth = today.getMonth();
  let todayDate = today.getDate();
  let todayDay = today.getDay();
  let time = (date > todayDate) ? date - todayDate : todayDate - date;

  if (fullYear == todayFullYear && month == todayMonth && date == todayDate)
    return timePart;

  if (fullYear == todayFullYear && month == todayMonth && todayDate - date == 1)
    return "Y'day" + ", " + timePart;

  if (fullYear == todayFullYear && month == todayMonth && day != todayDay && time <= 7)
    return dayMonthPart + ", " + dayPart + ", " + timePart;

  // To check if it's same day/date
  if (fullYear == todayFullYear && month == todayMonth && date == todayDate)
    return timePart;

  if (fullYear == todayFullYear)
    return dayMonthPart + ", " + timePart;

  dayMonthPart += "-" + fullYear; // Append the year if it's not the same as the current year

  return dayMonthPart + ", " + timePart;
}

// Global function assignments
window.showModal = showModal;
window.closeModal = closeModal;
window.deleteMember = deleteMember;
window.toggleSection = toggleSection;
window.expandAll = expandAll;
window.collapseAll = collapseAll;
window.exportJSON = exportJSON;
window.setEditMode = setEditMode;
window.openLinkModal = openLinkModal;
window.unlinkSpouse = unlinkSpouse;
window.togglePin = togglePin;
window.focusOn = focusOn;
window.toggleCardTools = toggleCardTools;
window.setBranchExpanded = setBranchExpanded;
window.unlinkCoParent = unlinkCoParent;
window.closeLinkModal = closeLinkModal;
window.importJSON = importJSON;
window.navigateToPath = navigateToPath;
window.openPerson = openPerson;
window.openBulkAdd = openBulkAdd;
window.openChecks = openChecks;
window.setView = setView;
// ---------- Profile picture and photos ----------
let modalPics = { image: '', photos: [] };

function setStatus(id, text, bad)
{
  const el = document.getElementById(id);
  el.textContent = text || '';
  el.style.color = bad ? 'var(--danger-color, #b3402f)' : '';
}

function renderModalPics()
{
  const pic = document.getElementById('profilePic');
  const img = pic.querySelector('img');
  const icon = pic.querySelector('i');
  img.removeAttribute('data-picture');
  img.removeAttribute('data-state');
  img.removeAttribute('src');
  img.hidden = !modalPics.image;
  icon.hidden = !!modalPics.image;
  if (modalPics.image)
  {
    img.dataset.picture = modalPics.image;
    hydratePictures(pic);
  }
  document.getElementById('profilePicRemove').hidden = !modalPics.image;
  document.getElementById('profilePicChoose').lastChild.textContent = modalPics.image ? ' Change' : ' Choose';

  const grid = document.getElementById('photoGrid');
  grid.innerHTML = modalPics.photos.map((id, i) => `
    <div class="photo-cell" data-i="${i}">
      <img data-picture="${esc(id)}" alt="Picture ${i + 1}" loading="lazy">
      <div class="photo-cell-tools">
        <button type="button" class="tool-btn" data-act="profile" title="Use as profile"${id === modalPics.image ? ' disabled' : ''}><i class="fas fa-user-circle"></i></button>
        <button type="button" class="tool-btn" data-act="remove" title="Remove picture"><i class="fas fa-trash"></i></button>
      </div>
    </div>`).join('') || '<p class="form-hint">No pictures yet.</p>';
  hydratePictures(grid);
  syncModalPreview();
}

(function setupPictureControls()
{
  const profileInput = document.getElementById('profilePicInput');
  const photoInput = document.getElementById('photoInput');
  document.getElementById('profilePicChoose').addEventListener('click', () => profileInput.click());
  document.getElementById('profilePicRemove').addEventListener('click', () => { modalPics.image = ''; form().elements.image.value = ''; renderModalPics(); });
  const form = () => document.getElementById('memberForm');

  profileInput.addEventListener('change', async () =>
  {
    const file = profileInput.files[0];
    profileInput.value = '';
    if (!file) return;
    setStatus('profilePicHint', 'Uploading…');
    try
    {
      const id = await uploadPicture(file, (sent, total) => setStatus('profilePicHint', `Uploading ${Math.round(sent / total * 100)}%`));
      modalPics.image = id;
      form().elements.image.value = id;
      if (!modalPics.photos.includes(id)) modalPics.photos.push(id);
      setStatus('profilePicHint', '');
      renderModalPics();
    } catch (e) { setStatus('profilePicHint', e.message, true); }
  });

  document.getElementById('photoAdd').addEventListener('click', () => photoInput.click());
  photoInput.addEventListener('change', async () =>
  {
    const files = [...photoInput.files];
    photoInput.value = '';
    let done = 0;
    const failed = [];
    for (const file of files)
    {
      setStatus('photoStatus', `Uploading ${done + 1} of ${files.length}…`);
      try
      {
        const id = await uploadPicture(file, (sent, total) => setStatus('photoStatus', `Uploading ${done + 1} of ${files.length}… ${Math.round(sent / total * 100)}%`));
        if (!modalPics.photos.includes(id)) modalPics.photos.push(id);
      } catch (e) { failed.push(e.message); }
      done++;
    }
    setStatus('photoStatus', failed.length ? failed.join(' · ') : '', !!failed.length);
    renderModalPics();
  });

  document.getElementById('photoGrid').addEventListener('click', (e) =>
  {
    const cell = e.target.closest('.photo-cell');
    if (!cell) return;
    const i = Number(cell.dataset.i);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'remove')
    {
      const [gone] = modalPics.photos.splice(i, 1);
      if (gone === modalPics.image) { modalPics.image = ''; form().elements.image.value = ''; }
      renderModalPics();
    }
    else if (act === 'profile')
    {
      modalPics.image = modalPics.photos[i];
      form().elements.image.value = modalPics.image;
      renderModalPics();
    }
    else openPhotoViewer(modalPics.photos, i);
  });
})();

// Viewer: a person's pictures, one at a time, full size (fetched on demand)
let viewer = { list: [], i: 0, token: 0 };
function openPhotoViewer(list, i)
{
  viewer = { list, i, token: 0 };
  document.getElementById('photoViewer').hidden = false;
  showViewerPhoto();
}
async function showViewerPhoto()
{
  const { list, i } = viewer;
  const my = ++viewer.token;
  const img = document.getElementById('pvImg');
  const spin = document.getElementById('pvSpin');
  document.getElementById('pvCaption').textContent = `${i + 1} / ${list.length}`;
  document.getElementById('pvPrev').hidden = document.getElementById('pvNext').hidden = list.length < 2;
  img.removeAttribute('src');
  // Show the small preview straight away while the full picture loads
  spin.hidden = false;
  pictureUrl(list[i], { thumb: true }).then(u => { if (my === viewer.token && u && !img.src) img.src = u; }).catch(() => {});
  try
  {
    const u = await pictureUrl(list[i]);
    if (my === viewer.token) img.src = u;
  }
  catch (e) { if (my === viewer.token) document.getElementById('pvCaption').textContent = 'Could not load this picture'; }
  if (my === viewer.token) spin.hidden = true;
}
function closePhotoViewer() { document.getElementById('photoViewer').hidden = true; viewer.token++; }
function stepViewer(d)
{
  if (viewer.list.length < 2) return;
  viewer.i = (viewer.i + d + viewer.list.length) % viewer.list.length;
  showViewerPhoto();
}
document.getElementById('pvClose').addEventListener('click', closePhotoViewer);
document.getElementById('pvPrev').addEventListener('click', () => stepViewer(-1));
document.getElementById('pvNext').addEventListener('click', () => stepViewer(1));
document.getElementById('photoViewer').addEventListener('click', (e) => { if (e.target.id === 'photoViewer') closePhotoViewer(); });
document.addEventListener('keydown', (e) =>
{
  if (document.getElementById('photoViewer').hidden) return;
  if (e.key === 'Escape') { e.stopPropagation(); closePhotoViewer(); }
  else if (e.key === 'ArrowLeft') stepViewer(-1);
  else if (e.key === 'ArrowRight') stepViewer(1);
}, true);

// Tapping an avatar or the picture count opens that person's pictures
document.addEventListener('click', (e) =>
{
  const t = e.target.closest('[data-photos-path]');
  if (!t) return;
  const m = safeGetByPath(t.dataset.photosPath);
  if (!m) return;
  const list = [...new Set([m.image, ...(Array.isArray(m.photos) ? m.photos : [])].filter(isPictureId))];
  if (list.length) openPhotoViewer(list, 0);
  else if (/^https?:\/\//i.test(m.image || '')) window.open(m.image, '_blank', 'noopener');
});

// Installable, and readable without a connection (the tree itself is kept in localStorage)
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(import.meta.env.BASE_URL.replace(/\/?$/, '/') + 'sw.js').catch(() => {});
