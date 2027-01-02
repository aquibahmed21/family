// The family poster: the whole tree on one printable sheet, with the people and generations listed
// beside it. It is drawn once on a canvas, which is what the screen shows and what Image and PDF save,
// and only from the tree this viewer already has.
import { h } from './session.js';
import { pictureUrl } from './photos.js';
import { readLocal } from './settings.js';
import { note } from './controls.js';
import { layout, linkTo, years, CARD_W, CARD_H } from './movie.js';

const PAPER = '#f4efe2', INK = '#1d2b25', GREEN = '#1f5c47', SOFT = '#6b776f';
const BRANCHES = ['#1f6f52', '#b4772f', '#3f6fa8', '#a84a6a', '#6d55a8', '#6f7a2a'];
const TINT = { male: '#4a7aa8', female: '#c06a86' };
const MARGIN = 40, HEAD = 150, COL = 250, ROW = 20;
const MAX_PIXELS = 16e6, MAX_SIDE = 16000;   // what phone browsers can still hold

const body = (size, weight = 500) => `${weight} ${size}px Inter, sans-serif`;
const display = (size) => `600 ${size}px Fraunces, Georgia, serif`;

let box = null, sheet = null, zoom = 1, onKey = null;

function text(g, value, x, y, { font = body(12), colour = INK, align = 'left', max } = {})
{
  g.font = font; g.fillStyle = colour; g.textAlign = align;
  let t = String(value);
  while (max && t.length > 1 && g.measureText(t).width > max) t = t.slice(0, -2).trimEnd() + '…';
  g.fillText(t, x, y);
}

/** A name on at most two lines. */
function nameLines(g, name, width)
{
  g.font = body(13, 700);
  const words = String(name).split(/\s+/);
  let first = words.shift() || '';
  while (words.length && g.measureText(first + ' ' + words[0]).width <= width) first += ' ' + words.shift();
  return words.length ? [first, words.join(' ')] : [first];
}

function rounded(g, x, y, w, hh, r)
{
  g.beginPath();
  g.roundRect(x, y, w, hh, r);
}

function card(g, p, x, y, colour, picture)
{
  rounded(g, x, y, CARD_W, CARD_H, 14);
  g.fillStyle = '#fff'; g.fill();
  g.lineWidth = 2.5; g.strokeStyle = colour; g.stroke();
  const cx = x + CARD_W / 2, cy = y + 56, r = 40;
  const tint = TINT[String(p.gender || '').toLowerCase()] || SOFT;
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
  g.fillStyle = tint + '2e'; g.fillRect(cx - r, cy - r, r * 2, r * 2);
  if (picture)
  {
    const side = Math.min(picture.width, picture.height);
    g.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, cx - r, cy - r, r * 2, r * 2);
  }
  else text(g, String(p.name || '?').trim().charAt(0).toUpperCase(), cx, cy + 11, { font: display(32), colour: tint, align: 'center' });
  g.restore();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = p.dod ? '#9a9a9a' : tint; g.stroke();
  if (p.serial != null)
  {
    g.beginPath(); g.arc(x + CARD_W - 16, y + 16, 12, 0, Math.PI * 2); g.fillStyle = colour; g.fill();
    text(g, p.serial, x + CARD_W - 16, y + 20, { font: body(11, 700), colour: '#fff', align: 'center' });
  }
  const lines = nameLines(g, p.name || 'Unnamed', CARD_W - 14);
  lines.forEach((l, i) => text(g, l, cx, y + 120 + i * 17, { font: body(13, 700), align: 'center', max: CARD_W - 14 }));
  const when = years(p);
  if (when) text(g, when, cx, y + 160, { font: body(11), colour: SOFT, align: 'center', max: CARD_W - 10 });
}

/** Every placed family, each with the colour of the top person's child it descends from. */
function families(top)
{
  const out = [], branches = [];
  const visit = (node, colour) =>
  {
    out.push({ node, colour });
    for (const kid of node.kids)
    {
      let own = colour;
      if (node === top) { own = BRANCHES[branches.length % BRANCHES.length]; branches.push({ name: kid.person.name || 'Unnamed', colour: own }); }
      visit(kid, own);
    }
  };
  visit(top, GREEN);
  return { all: out, branches };
}

/** Pictures that cannot be loaded, or would stop the sheet being saved, are left as initials. */
async function loadPictures(people)
{
  const got = new Map();
  if (readLocal().cardPics === false) return got;
  await Promise.all(people.filter(p => p.image).map(async p =>
  {
    try
    {
      const url = await pictureUrl(p.image, { thumb: true });
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = url;
      await img.decode();
      got.set(p, img);
    }
    catch (e) { /* the initial stands in */ }
  }));
  return got;
}

async function draw(hooks)
{
  const doc = hooks.doc();
  const members = [...hooks.members()].sort((a, b) => (a.serial ?? 0) - (b.serial ?? 0));
  const top = layout(doc.rootPerson, 4, 1e9);
  const { all, branches } = families(top);
  const pictures = await loadPictures(all.flatMap(f => f.node.couple));
  await Promise.all([document.fonts.load(display(32)), document.fonts.load(body(13, 700))]).catch(() => {});

  const generations = new Map();
  for (const m of members) generations.set(m.generation, (generations.get(m.generation) || 0) + 1);
  const sideRows = generations.size + branches.length + 10;
  const treeW = Math.max(700, top.w), tall = Math.max(top.h, sideRows * ROW + 40);
  const listCols = Math.max(1, Math.ceil(members.length * ROW / Math.max(tall - 40, 400)));
  const perCol = Math.ceil(members.length / listCols);
  const inner = Math.max(tall, perCol * ROW + 40);
  const W = MARGIN * 4 + listCols * COL + treeW + COL, H = HEAD + inner + MARGIN;

  const scale = Math.min(2, Math.sqrt(MAX_PIXELS / (W * H)), MAX_SIDE / W, MAX_SIDE / H);
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(W * scale); canvas.height = Math.floor(H * scale);
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);

  g.fillStyle = GREEN; g.fillRect(0, 0, W, HEAD - 40);
  const title = `${doc.familyName || 'Family'} Family Tree`.replace(/family family/i, 'Family');
  text(g, title.toUpperCase(), W / 2, 62, { font: display(44), colour: '#fff', align: 'center', max: W - 80 });
  if (doc.tagline) text(g, doc.tagline, W / 2, 90, { font: body(15), colour: '#dbe9e1', align: 'center', max: W - 80 });

  const heading = (label, x, y) =>
  {
    text(g, label.toUpperCase(), x, y, { font: display(18), colour: GREEN });
    g.fillStyle = GREEN; g.fillRect(x, y + 7, COL - 20, 2);
  };
  heading('People', MARGIN, HEAD);
  members.forEach((m, i) =>
  {
    const x = MARGIN + Math.floor(i / perCol) * COL, y = HEAD + 30 + (i % perCol) * ROW;
    text(g, m.serial ?? '', x + 26, y, { font: body(11, 700), colour: GREEN, align: 'right' });
    text(g, m.name || 'Unnamed', x + 34, y, { max: COL - 54 });
  });

  const right = W - MARGIN - COL + 20;
  heading('Generations', right, HEAD);
  let y = HEAD + 30;
  for (const [gen, count] of [...generations].sort((a, b) => a[0] - b[0]))
  {
    text(g, `Generation ${gen}`, right, y);
    text(g, count, right + COL - 20, y, { font: body(12, 700), align: 'right' });
    y += ROW;
  }
  const key = (label, rows) =>
  {
    y += 24; heading(label, right, y); y += 30;
    for (const r of rows)
    {
      g.fillStyle = r.colour; rounded(g, right, y - 10, 14, 12, 3); g.fill();
      text(g, r.name, right + 22, y, { max: COL - 44 });
      y += ROW;
    }
  };
  if (branches.length) key('Branches', branches);
  key('Key', [{ name: 'Male', colour: TINT.male }, { name: 'Female', colour: TINT.female }, { name: 'Deceased', colour: '#9a9a9a' }]);

  g.translate(MARGIN * 2 + listCols * COL + (treeW - top.w) / 2, HEAD);
  for (const { node, colour } of all)
  {
    const link = linkTo(node);
    if (!link) continue;
    g.strokeStyle = node.parent === top ? GREEN : colour; g.lineWidth = 2.5;   // the top line is shared by every branch
    if (link.box) { rounded(g, link.box.x, link.box.y, link.box.width, link.box.height, 20); g.stroke(); }
    g.stroke(new Path2D(link.path));
  }
  for (const { node, colour } of all)
  {
    node.couple.forEach((p, i) =>
    {
      const x = node.x + i * (CARD_W + 8);
      if (i) { g.fillStyle = colour; g.fillRect(x - 8, node.y + 56, 8, 3); }
      card(g, p, x, node.y, colour, pictures.get(p));
    });
  }
  return { canvas, w: W, h: H };
}

// ---- saving ----------------------------------------------------------------------------------
const blobOf = (canvas, type, quality) => new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('too large'))), type, quality));

/** A one-page PDF holding the sheet as a JPEG, so no library is needed. */
async function pdfOf({ canvas, w, h: height })
{
  const jpeg = await blobOf(canvas, 'image/jpeg', 0.92);
  const k = Math.min(0.75, 14400 / Math.max(w, height));     // 14400 pt is the largest page a PDF allows
  const pw = (w * k).toFixed(2), ph = (height * k).toFixed(2);
  const draw = `q ${pw} 0 0 ${ph} 0 0 cm /I Do Q`;
  const objects = [
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`],
    [`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`, jpeg, '\nendstream'],
    [`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`]
  ];
  const parts = [], offsets = [];
  let length = 0;
  const add = (part) => { parts.push(part); length += part.size ?? part.length; };
  add('%PDF-1.4\n');
  objects.forEach((o, i) => { offsets.push(length); add(`${i + 1} 0 obj\n`); o.forEach(add); add('\nendobj\n'); });
  const xref = length;
  add(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`);
  add(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

async function save(kind, name)
{
  try
  {
    const blob = kind === 'pdf' ? await pdfOf(sheet) : await blobOf(sheet.canvas, 'image/png');
    const a = h('a', { href: URL.createObjectURL(blob), download: `${name}.${kind}` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    note('Saved');
  }
  catch (e) { note('Save failed'); }
}

// ---- viewer ----------------------------------------------------------------------------------
export function closePoster()
{
  if (!box) return;
  document.removeEventListener('keydown', onKey, true);
  box.remove();
  box = sheet = null;
}

/** `hooks`: doc(), members(). */
export async function openPoster(hooks)
{
  if (box || !hooks.doc()?.rootPerson) return;
  const stage = h('div', { class: 'po-stage' }, h('p', {}, 'Drawing…'));
  const name = String(hooks.doc().familyName || 'family').replace(/[^\p{L}\p{N}]+/gu, '-');
  const setZoom = (z) =>
  {
    if (!sheet) return;
    // keep the same spot in the middle
    const cx = (stage.scrollLeft + stage.clientWidth / 2) / zoom, cy = (stage.scrollTop + stage.clientHeight / 2) / zoom;
    zoom = Math.min(2, Math.max(0.05, z));
    sheet.canvas.style.width = sheet.w * zoom + 'px';
    stage.scrollTo(cx * zoom - stage.clientWidth / 2, cy * zoom - stage.clientHeight / 2);
  };
  const fit = () => setZoom(Math.min((stage.clientWidth - 16) / sheet.w, (stage.clientHeight - 16) / sheet.h));
  const button = (ic, tip, onclick, label) => h('button', { type: 'button', class: 'po-btn', title: tip, 'aria-label': tip, onclick },
    h('i', { class: 'fas fa-' + ic, 'aria-hidden': 'true' }), label || null);
  const tools = [
    button('minus', 'Zoom out', () => setZoom(zoom / 1.3)),
    button('expand', 'Fit screen', () => sheet && fit()),
    button('plus', 'Zoom in', () => setZoom(zoom * 1.3)),
    button('image', 'Save image', () => save('png', name), 'Image'),
    button('file-pdf', 'Save PDF', () => save('pdf', name), 'PDF')
  ];
  tools.slice(3).forEach(b => { b.disabled = true; b.classList.add('po-save'); });
  box = h('div', { class: 'poster', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Family poster' },
    h('div', { class: 'po-bar' }, tools, button('xmark', 'Close', closePoster)), stage);
  onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePoster(); } };
  document.addEventListener('keydown', onKey, true);
  document.body.append(box);
  // a mouse drags the sheet; a finger already scrolls it
  let from = null;
  stage.onpointerdown = (e) => { if (e.pointerType === 'mouse') from = { x: e.clientX + stage.scrollLeft, y: e.clientY + stage.scrollTop }; };
  stage.onpointermove = (e) => { if (from && e.buttons) stage.scrollTo(from.x - e.clientX, from.y - e.clientY); };

  const mine = box;
  try
  {
    // let the window show before the long draw
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const drawn = await draw(hooks);
    if (box !== mine) return;           // closed while drawing
    sheet = drawn;
    stage.replaceChildren(sheet.canvas);
    // open readable: the whole width when that is not too small, else scrolled to the top person
    zoom = 1;
    setZoom(Math.max(0.35, Math.min(1, (stage.clientWidth - 16) / sheet.w)));
    stage.scrollTo((stage.scrollWidth - stage.clientWidth) / 2, 0);
    tools.slice(3).forEach(b => { b.disabled = false; });
  }
  catch (e) { console.error(e); stage.replaceChildren(h('p', {}, 'Poster failed')); }
}
