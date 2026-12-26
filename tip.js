// Names what a control does: on mouse hover or keyboard focus, and on a long press by touch.
// The words come from data-tip, else title, else aria-label.
const TARGET = '[data-tip], [title], [aria-label]:is(button, a, input), [role="button"][aria-label]';
const HOVER_MS = 350, PRESS_MS = 450, LINGER_MS = 1600, MOVE_PX = 10;

const tip = document.createElement('div');
tip.className = 'ui-tip';
tip.setAttribute('role', 'tooltip');
tip.hidden = true;
document.body.append(tip);

let owner = null, timer = 0, press = null, swallow = false;

/** The browser's own tooltip must never show as well, so a title is moved to data-tip. */
function textOf(el)
{
  const title = el.getAttribute('title');
  if (title)
  {
    el.setAttribute('data-tip', title);
    if (!el.hasAttribute('aria-label') && !el.textContent.trim()) el.setAttribute('aria-label', title);
    el.removeAttribute('title');
  }
  return el.getAttribute('data-tip') || el.getAttribute('aria-label') || '';
}

function hide()
{
  clearTimeout(timer);
  tip.hidden = true;
  owner = null;
}

function show(el, touch)
{
  const text = textOf(el);
  if (!text || !el.isConnected) return;
  // a label already on screen needs no second copy under a mouse
  if (!touch && el.innerText?.trim().toLowerCase() === text.trim().toLowerCase()) return;
  tip.textContent = text;
  tip.hidden = false;
  const a = el.getBoundingClientRect();
  const width = tip.offsetWidth, height = tip.offsetHeight;
  const above = a.top - height - 8;
  tip.style.left = Math.max(6, Math.min(a.left + a.width / 2 - width / 2, document.documentElement.clientWidth - width - 6)) + 'px';
  tip.style.top = (above > 4 ? above : a.bottom + 8) + 'px';
}

function later(el, ms)
{
  clearTimeout(timer);
  timer = setTimeout(() => show(el), ms);
}

const targetOf = (node) => (node instanceof Element ? node.closest(TARGET) : null);

document.addEventListener('pointerover', (e) =>
{
  if (e.pointerType === 'touch') return;
  const el = targetOf(e.target);
  if (el === owner) return;
  hide();
  if (el) { owner = el; textOf(el); later(el, HOVER_MS); }
}, true);

document.addEventListener('focusin', (e) =>
{
  const el = targetOf(e.target);
  if (el && e.target.matches(':focus-visible') && !e.target.matches('input, textarea')) { hide(); owner = el; later(el, HOVER_MS); }
});
document.addEventListener('focusout', hide);

document.addEventListener('pointerdown', (e) =>
{
  swallow = false;
  if (e.pointerType !== 'touch') { clearTimeout(timer); tip.hidden = true; return; }
  hide();
  const el = targetOf(e.target);
  if (!el || el.matches('input, textarea')) return;
  textOf(el);
  press = { x: e.clientX, y: e.clientY };
  timer = setTimeout(() => { swallow = true; show(el, true); }, PRESS_MS);
}, true);

function release()
{
  if (!press) return;
  press = null;
  clearTimeout(timer);
  if (!tip.hidden) timer = setTimeout(hide, LINGER_MS);
}
document.addEventListener('pointerup', release, true);
document.addEventListener('pointercancel', release, true);
document.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOVE_PX) { press = null; hide(); } }, true);
document.addEventListener('scroll', hide, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); }, true);

// a long press only explains: it must not also act, or open the browser's own menu
document.addEventListener('click', (e) => { if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
document.addEventListener('contextmenu', (e) => { if (press && targetOf(e.target)) e.preventDefault(); }, true);
