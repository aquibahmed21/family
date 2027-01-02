// The generation movie: a full-screen player with three looks (tree grows, one screen per
// generation, one family line) and soft music. It draws only the tree this viewer already has, so
// each role sees in the movie exactly what it sees elsewhere.
import { h } from './session.js';
import { hydratePictures } from './photos.js';
import { readLocal, writeLocal } from './settings.js';

export const CARD_W = 132, CARD_H = 186;
const GAP_X = 18, GAP_Y = 62;
const SVG = 'http://www.w3.org/2000/svg';
const LINE_COLOURS = ['#e3bd82', '#8fc4a8', '#9db8e0', '#e39db2', '#c9b0e8'];
const BIG = 150;   // people: beyond this, cards shrink so more fit and the movie stays short
const LOOKS = [['tree', 'sitemap', 'Tree grows'], ['screens', 'table-cells', 'Screens'], ['line', 'arrow-down-long', 'My line'], ['all', 'play', 'Play all']];
const icon = (name) => h('i', { class: 'fas fa-' + name, 'aria-hidden': 'true' });
const cut = (text, n) => { const t = String(text || '').trim().split('\n')[0]; return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const yearOf = (s) => /^\d{4}/.exec(s || '')?.[0];

let X = null, box = null, stage, head, bar, playBtn, soundBtn;
let scenes = [], at = 0, playing = false, timer = 0, left = 0, since = 0;

// ---- one person ------------------------------------------------------------------------------
export function years(p)
{
  const born = yearOf(p.dob), died = yearOf(p.dod);
  return born && died ? `${born} – ${died}` : born ? `Born ${born}` : died ? `Died ${died}` : '';
}

function face(p)
{
  const pic = p.image && readLocal().cardPics !== false;
  return h('div', { class: 'mv-face' }, pic ? h('img', { alt: '', 'data-picture': p.image }) : null, h('i', { class: 'fas fa-user', hidden: !!pic }));
}

function card(p, extra = '')
{
  const show = readLocal();
  const story = show.cardNotes === false ? '' : cut(p.story || p.notes, 90);
  const when = years(p);
  return h('div', { class: `mv-card ${String(p.gender || '').toLowerCase()} ${extra}`.trim() }, face(p),
    h('strong', {}, p.name || 'Unnamed'),
    when ? h('span', { class: 'mv-years' }, when) : null,
    story ? h('small', {}, story) : null);
}

/** A child's parents: the one it is recorded under, and the partner when that is known. */
function parentsOf(kid)
{
  const couple = kid.parent.couple;
  const other = kid.from ? couple[kid.from] : couple.find(p => p.serial != null && p.serial === kid.person.coParent);
  return other ? [couple[0], other] : [couple[0]];
}

const chip = (p) => h('span', { class: `mv-parent ${String(p.gender || '').toLowerCase()}` }, face(p), h('b', {}, p.name || 'Unnamed'));

const storyTime = (people) => (people.some(p => p.story || p.notes) ? 1400 : 0);

// ---- look 1: the tree grows ------------------------------------------------------------------
/**
 * A tidy tree with one row per generation. Childless brothers and sisters standing next to each other
 * form a block of at most `cols` by `rows`. A bigger family takes turns: each page of the block sits
 * in the same place under the parent, so the parent never leaves the screen.
 */
export function layout(root, cols, rows)
{
  const size = (person) =>
  {
    const couple = [person, ...(person.spouses || [])];
    const own = couple.length * CARD_W + (couple.length - 1) * 8;
    const kids = couple.flatMap((p, mother) => (p.children || []).map(c => ({ ...size(c), from: mother })));
    const node = { person, couple, own, kids, blocks: [] };
    let leaves = null;
    for (const kid of node.kids)
    {
      if (kid.kids.length) { node.blocks.push({ items: [kid], w: kid.w, h: kid.h }); leaves = null; continue; }
      if (leaves?.from !== kid.from) node.blocks.push(leaves = { items: [], grid: true, from: kid.from });
      leaves.items.push(kid);
    }
    for (const block of node.blocks.filter(x => x.grid))
    {
      const per = Math.max(1, Math.min(cols, Math.ceil(Math.sqrt(block.items.length * 2))));
      const lines = Array.from({ length: Math.ceil(block.items.length / per) }, (_, i) => block.items.slice(i * per, (i + 1) * per));
      block.pages = Array.from({ length: Math.ceil(lines.length / rows) }, (_, i) => lines.slice(i * rows, (i + 1) * rows));
      const width = (r) => r.reduce((sum, k) => sum + k.own + GAP_X, -GAP_X);
      block.w = Math.max(...lines.map(width));
      block.h = Math.min(lines.length, rows) * (CARD_H + GAP_Y) - GAP_Y;
    }
    node.kidsW = node.blocks.reduce((sum, x) => sum + x.w + GAP_X, -GAP_X);
    node.w = Math.max(own, node.kidsW);
    node.h = CARD_H + (node.blocks.length ? GAP_Y + Math.max(...node.blocks.map(x => x.h)) : 0);
    return node;
  };
  const top = size(root);
  const place = (node, x, y) =>
  {
    node.x = x + (node.w - node.own) / 2; node.y = y;
    let bx = x + (node.w - node.kidsW) / 2;
    const ky = y + CARD_H + GAP_Y;
    for (const block of node.blocks)
    {
      if (!block.grid) place(block.items[0], bx, ky);
      else block.pages.forEach((page, p) => page.forEach((row, i) =>
      {
        let rx = bx + (block.w - row.reduce((sum, k) => sum + k.own + GAP_X, -GAP_X)) / 2;
        for (const kid of row) { place(kid, rx, ky + i * (CARD_H + GAP_Y)); kid.turn = { block, page: p }; rx += kid.own + GAP_X; }
      }));
      bx += block.w + GAP_X;
    }
    for (const kid of node.kids) kid.parent = node;
  };
  place(top, 0, 0);
  return top;
}

/**
 * The line from a parent down to one child: { mother, path, box? }. Brothers and sisters stacked in rows
 * share one frame and one line (null for all but the first).
 */
export function linkTo(kid)
{
  if (!kid.parent) return null;
  const page = kid.turn && kid.turn.block.pages[kid.turn.page];
  const stacked = page && page.length > 1;
  if (stacked && page[0][0] !== kid) return null;
  const couple = kid.parent.couple.length;
  const fromX = kid.parent.x + kid.from * (CARD_W + 8) + CARD_W / 2;
  // each partner's line runs at its own height
  const bus = kid.parent.y + CARD_H + (couple > 2 ? 12 + kid.from * Math.min(12, 40 / (couple - 1)) : GAP_Y / 2);
  let toX = kid.x + CARD_W / 2, toY = kid.y, box = null;
  if (stacked)
  {
    const f = frame(page.flat());
    box = { x: f.l - 7, y: f.t - 7, width: f.r - f.l + 14, height: f.b - f.t + 14 };
    toX = (f.l + f.r) / 2; toY = box.y;
  }
  return { mother: couple > 2 ? kid.from : null, box, path: `M${fromX} ${kid.parent.y + CARD_H} V${bus} H${toX} V${toY}` };
}

const frame = (nodes) => ({
  l: Math.min(...nodes.map(u => u.x)), r: Math.max(...nodes.map(u => u.x + u.own)),
  t: Math.min(...nodes.map(u => u.y)), b: Math.max(...nodes.map(u => u.y + CARD_H))
});
const withParents = (kids) => [...new Set([...kids, ...kids.map(k => k.parent).filter(Boolean)])];
const scaleFor = (f, W, H) => Math.min((W - 24) / (f.r - f.l), (H - 24) / (f.b - f.t), 1.35);

function treeScenes(root)
{
  box.classList.add('mv-tree');
  const W = stage.clientWidth, H = stage.clientHeight;
  // the smallest size cards may shrink to: a wide screen keeps faces large, and a short one (a phone
  // on its side) must still hold a parent above a child
  const least = Math.min(W > 900 ? 0.8 : X.members().length > BIG ? 0.5 : 0.6, (H - 24) / (2 * CARD_H + GAP_Y));
  const cols = Math.max(2, Math.floor(W / 0.7 / (CARD_W + GAP_X)));
  // as many rows as still fit under the parent at the size a full row is shown
  const shownAt = Math.max(least, Math.min(1.35, (W - 24) / (cols * (CARD_W + GAP_X) - GAP_X)));
  const top = layout(root, cols, Math.max(1, Math.floor(((H - 24) / Math.min(shownAt, Math.max(least, 0.7)) - CARD_H) / (CARD_H + GAP_Y))));
  const room = Math.min(least, Math.max(0.48, (W - 24) / top.own));
  const fits = (kids) => scaleFor(frame(kids), W, H) >= room;
  const samePage = (a, b) => !a.turn && !b.turn || a.turn?.block === b.turn?.block && a.turn?.page === b.turn?.page || a.turn?.block !== b.turn?.block;
  // generation by generation; neighbouring families share a scene while they all stay readable
  const steps = [{ kids: [top], gen: 1 }];
  for (let gen = 2, level = [top]; level.length; gen++)
  {
    let open = null;
    for (const node of level) for (const kid of node.kids)
    {
      if (open && open.kids.every(k => samePage(k, kid)) && new Set([...open.kids, kid].map(k => parentsOf(k).map(p => p.serial).join())).size <= 2 && fits(withParents([...open.kids, kid]))) open.kids.push(kid);
      else steps.push(open = { kids: [kid], gen });
    }
    level = level.flatMap(n => n.kids);
  }
  const lines = document.createElementNS(SVG, 'svg');
  lines.setAttribute('class', 'mv-lines');
  const world = h('div', { class: 'mv-world' }, lines);
  const shown = [];   // [element, the step that reveals it, the child it belongs to]
  steps.forEach((step, i) =>
  {
    for (const kid of step.kids)
    {
      const unit = h('div', { class: 'mv-unit', style: `left:${kid.x}px;top:${kid.y}px` }, kid.couple.map((p, n) => card(p, n ? 'spouse' : '')));
      world.append(unit);
      shown.push([unit, i, kid]);
      const link = linkTo(kid);
      if (!link) continue;
      const draw = (tag, attrs) =>
      {
        const el = document.createElementNS(SVG, tag);
        for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
        if (link.mother != null) el.style.stroke = LINE_COLOURS[link.mother % LINE_COLOURS.length];
        lines.append(el);
        shown.push([el, i, kid]);
      };
      if (link.box) draw('rect', { ...link.box, rx: 24, pathLength: 1 });
      draw('path', { d: link.path, pathLength: 1 });
    }
  });
  // a huge family plays each step faster and does not stop for stories
  const pace = Math.max(1500, Math.min(3000, 180000 / steps.length));
  return steps.map((step, i) =>
  {
    return {
      title: `Generation ${step.gen}`,
      parents: [...new Set(step.kids.filter(k => k.parent).flatMap(parentsOf))],   // a shared father shows once
      ms: pace + (steps.length > 80 ? 0 : storyTime(step.kids.flatMap(k => k.couple))),
      draw()
      {
        if (world.parentNode !== stage) stage.replaceChildren(world);
        world.getBoundingClientRect();          // lets the newly revealed pieces animate from hidden
        const turns = new Map();              // block -> the page on show
        steps.slice(0, i + 1).forEach(s => s.kids.forEach(k => { if (k.turn) turns.set(k.turn.block, k.turn.page); }));
        for (const [el, when, kid] of shown) el.classList.toggle('on', when <= i && (!kid.turn || turns.get(kid.turn.block) === kid.turn.page));
        // the camera frames the parents and the newcomers; when both cannot fit, the newcomers win
        const W = stage.clientWidth, H = stage.clientHeight;
        let f = frame(withParents(step.kids));
        if (scaleFor(f, W, H) < room * 0.85) f = frame(step.kids);
        const s = Math.max(room * 0.85, scaleFor(f, W, H));
        world.style.transform = `translate(${W / 2 - (f.l + f.r) / 2 * s}px, ${H / 2 - (f.t + f.b) / 2 * s}px) scale(${s})`;
      }
    };
  });
}

// ---- look 2: one screen per generation -------------------------------------------------------
function screenScenes(members)
{
  const zoom = members.length > BIG ? 0.75 : 1;
  const cols = Math.max(2, Math.floor((stage.clientWidth - 16) / zoom / (CARD_W + 10)));
  const rows = Math.max(1, Math.floor((stage.clientHeight - 16) / zoom / (CARD_H + 10)));
  const fit = cols * rows;
  const byGen = new Map();
  for (const m of members) (byGen.get(m.generation) || byGen.set(m.generation, []).get(m.generation)).push(X.person(m.path));
  const pages = [...byGen].sort((a, b) => a[0] - b[0]).flatMap(([gen, people]) =>
    Array.from({ length: Math.ceil(people.length / fit) }, (_, i) => ({ gen, total: people.length, people: people.slice(i * fit, (i + 1) * fit) })));
  const pace = Math.max(2500, Math.min(4000, 180000 / pages.length));
  return pages.map(page => ({
    title: `Generation ${page.gen}`,
    sub: `${page.total} ${page.total === 1 ? 'person' : 'people'}`,
    ms: pace + storyTime(page.people),
    draw()
    {
      stage.replaceChildren(h('div', { class: 'mv-grid', style: `zoom:${zoom}` }, page.people.map((p, i) =>
      {
        const c = card(p, 'in');
        c.style.animationDelay = Math.min(i * 90, 900) + 'ms';
        return c;
      })));
    }
  }));
}

// ---- look 3: one family line -----------------------------------------------------------------
function lineScenes(path)
{
  const parts = path.split('.');
  const chain = parts.map((_, i) => parts.slice(0, i + 1).join('.')).map(p => X.person(p)).filter(Boolean);
  return chain.map((p, i) => ({
    title: i === chain.length - 1 ? p.name || 'Unnamed' : 'My line',
    sub: `${i + 1} of ${chain.length}`,
    ms: 3000 + storyTime([p]),
    draw() { stage.replaceChildren(h('div', { class: 'mv-one' }, card(p, 'big in'))); }
  }));
}

// ---- music: a slow, soft loop made here, so there is no file to fetch -------------------------
const SOUND_KEY = 'fam_movie_sound';
const CHORDS = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]];   // Am F C G
const soundOn = () => { try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) { return true; } };
let audio = null, master = null, loop = 0, nextAt = 0, chord = 0;

function tone(freq, start, length, volume, type)
{
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type; osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + length * 0.3);
  gain.gain.linearRampToValueAtTime(0, start + length);
  osc.connect(gain).connect(master);
  osc.start(start); osc.stop(start + length);
}

function schedule()
{
  while (nextAt < audio.currentTime + 1.5)
  {
    const notes = CHORDS[chord++ % CHORDS.length];
    for (const f of notes) tone(f, nextAt, 5, 0.05, 'sine');
    tone(notes[0] / 2, nextAt, 5, 0.06, 'triangle');
    notes.forEach((f, i) => tone(f * 2, nextAt + 0.4 + i, 1.8, 0.025, 'sine'));   // a gentle arpeggio
    nextAt += 4;
  }
}

/** Only ever called from a press, which is what browsers need before they allow sound. */
function startMusic()
{
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!audio)
  {
    audio = new Ctx();
    master = audio.createGain();
    const soft = audio.createBiquadFilter();
    soft.type = 'lowpass'; soft.frequency.value = 1400;
    master.connect(soft).connect(audio.destination);
    master.gain.value = soundOn() ? 1 : 0;
    nextAt = 0.1; chord = 0;
    loop = setInterval(schedule, 400);
  }
  audio.resume().catch(() => {});
}

function stopMusic()
{
  clearInterval(loop);
  audio?.close();
  audio = master = null;
}

function showSound()
{
  const on = soundOn();
  soundBtn.replaceChildren(icon(on ? 'volume-high' : 'volume-xmark'));
  soundBtn.title = on ? 'Sound off' : 'Sound on';
  soundBtn.setAttribute('aria-label', soundBtn.title);
  if (master) master.gain.value = on ? 1 : 0;
}

// ---- player ----------------------------------------------------------------------------------
function setPlaying(on)
{
  clearTimeout(timer);
  if (playing) left = Math.max(400, left - (Date.now() - since));
  playing = on;
  // closing the movie can beat these, which is fine
  if (on) { since = Date.now(); timer = setTimeout(next, left); audio?.resume().catch(() => {}); }
  else audio?.suspend().catch(() => {});
  playBtn.replaceChildren(icon(on ? 'pause' : 'play'));
  playBtn.title = on ? 'Pause' : 'Play';
  playBtn.setAttribute('aria-label', playBtn.title);
}

function show(i)
{
  if (!scenes.length) return;      // still on the choice of looks
  at = Math.max(0, Math.min(i, scenes.length - 1));
  const scene = scenes[at];
  head.replaceChildren(h('h2', {}, scene.title), ...(scene.sub ? [h('p', {}, scene.sub)] : []),
    ...(scene.parents?.length ? [h('div', { class: 'mv-parents' }, scene.parents.map(chip))] : []));
  scene.draw();
  hydratePictures(box);
  bar.style.width = ((at + 1) / scenes.length * 100) + '%';
  left = scene.ms;
  if (playing) { clearTimeout(timer); since = Date.now(); timer = setTimeout(next, left); }
}

function next()
{
  if (at < scenes.length - 1) return show(at + 1);
  setPlaying(false);
  left = 0;
}

function toggle()
{
  if (!scenes.length) return;
  if (!playing && at === scenes.length - 1 && left <= 400) { playing = false; show(0); }   // play again
  setPlaying(!playing);
}

function play(look, linePath)
{
  box.classList.remove('choosing');
  const data = X.doc();
  const make = {
    tree: () => treeScenes(data.rootPerson),
    screens: () => screenScenes(X.members()),
    line: () => (linePath ? lineScenes(linePath) : [])
  };
  scenes = look === 'all' ? [...make.tree(), ...make.screens(), ...make.line()] : make[look]();
  startMusic();
  playing = false;
  at = 0;
  show(0);
  setPlaying(true);
  playBtn.focus();
}

/** My line needs a person: "who you are" from Settings, else the viewer chooses one. */
function choose(look)
{
  const me = X.me()?.path;
  if (look !== 'line' && look !== 'all') return play(look);
  if (me) return play(look, me);
  const select = h('select', { class: 'auth-input', 'aria-label': 'Person' }, X.members().map(m => h('option', { value: m.path }, `${m.name || 'Unnamed'} #${m.serial ?? ''}`)));
  stage.replaceChildren(h('div', { class: 'mv-menu' }, h('h3', {}, 'Whose line?'), select,
    h('button', { type: 'button', class: 'auth-btn', onclick: () => play(look, select.value) }, 'Play')));
}

function menu()
{
  setPlaying(false);
  stopMusic();
  scenes = [];
  box.classList.remove('mv-tree');
  box.classList.add('choosing');
  head.replaceChildren(h('h2', {}, X.doc().familyName || 'Family'));
  stage.replaceChildren(h('div', { class: 'mv-menu' }, LOOKS.map(([key, ic, label]) =>
    h('button', { type: 'button', class: 'mv-look', 'data-look': key, onclick: () => choose(key) }, icon(ic), h('span', {}, label)))));
  stage.querySelector('button').focus();
}

function onKey(e)
{
  if (document.querySelector('.ui-pop')) return;          // the dropdown handles its own keys
  const act = { Escape: closeMovie, ' ': toggle, ArrowRight: () => scenes.length && show(at + 1), ArrowLeft: () => scenes.length && show(at - 1) }[e.key];
  if (!act || (e.key === ' ' && e.target.closest?.('button'))) return;   // a focused button takes Space itself
  e.preventDefault(); e.stopPropagation();
  act();
}

const onHide = () => { if (document.hidden && playing) setPlaying(false); };
const onResize = () => { if (scenes.length) scenes[at].draw(); hydratePictures(stage); };

export function closeMovie()
{
  if (!box) return;
  setPlaying(false);
  stopMusic();
  document.removeEventListener('keydown', onKey, true);
  document.removeEventListener('visibilitychange', onHide);
  window.removeEventListener('resize', onResize);
  box.remove();
  box = null;
  document.body.classList.remove('mv-open');
}

/** `hooks`: doc(), members(), person(path), me(). */
export function openMovie(hooks)
{
  X = hooks;
  if (box || !X.doc()?.rootPerson) return;
  const button = (ic, tip, onclick) => h('button', { type: 'button', class: 'mv-btn', title: tip, 'aria-label': tip, onclick }, icon(ic));
  head = h('div', { class: 'mv-head' });
  stage = h('div', { class: 'mv-stage', onclick: (e) => { if (scenes.length && !e.target.closest('button')) toggle(); } });
  bar = h('i');
  playBtn = button('play', 'Play', toggle);
  soundBtn = button('volume-high', 'Sound off', () =>
  {
    try { localStorage.setItem(SOUND_KEY, soundOn() ? 'off' : 'on'); } catch (e) { /* storage blocked */ }
    showSound();
  });
  box = h('div', { class: 'movie', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Family movie' },
    head, button('xmark', 'Close', closeMovie), stage,
    h('div', { class: 'mv-controls' },
      button('table-cells-large', 'Change look', menu),
      button('backward-step', 'Back', () => show(at - 1)),
      playBtn,
      button('forward-step', 'Next', () => show(at + 1)),
      soundBtn,
      h('div', { class: 'mv-bar' }, bar)));
  box.children[1].classList.add('mv-close');
  document.body.append(box);
  document.body.classList.add('mv-open');
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('resize', onResize);
  playing = false;
  showSound();
  menu();
}
