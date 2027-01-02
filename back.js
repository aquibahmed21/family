// The phone's Back (gesture or button) closes what is open, newest first, and leaves the app only when
// nothing is. Each open layer owns one history entry. Layers are read from the page itself, so whatever
// opens or closes one (a button, Escape, a tap outside) keeps history in step without saying so.
import { closePop, note } from './controls.js';
import { closeMovie } from './movie.js';
import { closePoster } from './poster.js';

const all = (sel) => [...document.querySelectorAll(sel)];
const one = (sel) => document.querySelector(sel);
const shown = (el) => !!el && el.getClientRects().length > 0;
const click = (sel) => () => one(sel)?.click();

let home = 'tree';

// The lowest layer is the app itself: the first Back only warns, and a second one soon after leaves.
let leaving = 0;
function warn()
{
  note('Back again exits');
  leaving = setTimeout(() => { leaving = 0; soon(); }, 3500);   // as long as the note shows
}
/** Every open layer as [key, close], the lowest first (only matters when several appear at once). */
function openLayers()
{
  const found = [];
  const add = (open, key, close) => { if (open) found.push([key, close]); };
  add(!leaving, 'app', warn);
  const view = one('.container')?.getAttribute('data-view');
  add(view && view !== home, 'view', click(`.view-btn[data-view="${home}"]`));
  add(shown(one('.focus-exit')), 'focus', click('.focus-exit'));
  add(one('#filterPanel:not([hidden])'), 'search', click('#searchToggleBtn'));
  add(shown(one('#backToResultsBtn')) && one('#filterPanel:not([hidden])'), 'results', click('#backToResultsBtn'));
  add(one('#dataPanel:not([hidden])'), 'data', click('#dataBtn'));
  add(one('.container[data-edit]'), 'edit', click('#editModeBtn'));
  for (const btn of all('.more-btn[aria-expanded="true"]')) add(shown(btn), btn, () => btn.click());
  add(one('#modal.show'), 'modal', () => window.closeModal());
  add(one('#linkModal.show'), 'link', () => window.closeLinkModal());
  for (const box of all('.auth-overlay')) { const x = box.querySelector('.auth-x'); add(x, box, () => x.click()); }
  add(one('.chip-menu:not([hidden])'), 'chip', () => { one('.chip-menu').hidden = true; });
  add(one('.poster'), 'poster', closePoster);
  add(one('.movie'), 'movie', closeMovie);
  // while it plays, Back returns to the choice of looks first
  add(one('.movie:not(.choosing)'), 'playing', click('.mv-controls button'));
  add(one('#photoViewer:not([hidden])'), 'photo', click('#pvClose'));
  add(one('.ui-pop'), 'pop', closePop);
  return found;
}

let stack = [];          // open layers in the order they were opened
let depth = 0;           // history entries above the app's first one
let moving = null;       // called when a history.go() of our own arrives
let waiting = false;

function read()
{
  const now = new Map(openLayers());
  stack = stack.filter(([key]) => now.has(key)).map(([key]) => [key, now.get(key)]);
  for (const [key, close] of now) if (!stack.some(l => l[0] === key)) stack.push([key, close]);
  stack.sort((a, b) => (b[0] === 'app') - (a[0] === 'app'));   // always underneath
}

function go(delta, then)
{
  moving = then || (() => {});
  history.go(delta);
}

function sync()
{
  waiting = false;
  if (moving) return;
  read();
  if (depth > stack.length) { go(stack.length - depth); return; }
  // a browser skips entries added before the first tap, so wait for one
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  while (depth < stack.length) history.pushState({ layer: ++depth }, '');
}

function soon()
{
  if (waiting) return;
  waiting = true;
  setTimeout(sync);
}

window.addEventListener('popstate', (e) =>
{
  depth = e.state?.layer || 0;
  if (moving) { const then = moving; moving = null; then(); soon(); return; }
  read();
  while (stack.length > depth) stack.pop()[1]();
  soon();
});

/** location.reload() that first drops our entries, so Back never walks through a stale copy of the page. */
export function reload()
{
  if (!depth) return location.reload();
  go(-depth, () => location.reload());
}

export function initBack(startView)
{
  home = startView;
  new MutationObserver(soon).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'style', 'aria-expanded', 'data-view', 'data-edit'] });
  document.addEventListener('click', soon);
  document.addEventListener('keydown', soon);
  // reloaded by the browser while something was open: step back to the first entry
  if (history.state?.layer) go(-history.state.layer);
  soon();
}
