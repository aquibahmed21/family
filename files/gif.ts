/**
 * Minimal animated-GIF (GIF89a) encoder for video thumbnails: one shared palette (median cut), LZW,
 * endless loop. Pure – no DOM – so it runs the same in the app and in tests. Small output is the goal
 * (thumbnails stay under 50 KB), so there is no dithering and the palette is capped.
 */

export interface GifOptions {
  width: number;
  height: number;
  /** Time each frame is shown. */
  delayMs: number;
  /** Palette size, 2..256. */
  maxColors: number;
}

interface Entry {
  r: number;
  g: number;
  b: number;
  n: number;
}

/** 5 bits per channel: the key used for histogram and for the nearest-colour cache. */
const key15 = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

/** Median-cut palette over all frames. Returns packed r,g,b triples (at most maxColors of them). */
export function buildPalette(frames: ArrayLike<number>[], pixels: number, maxColors: number): Uint8Array {
  const hist = new Map<number, number>();
  const step = Math.max(1, Math.floor(pixels / 8000)); // sampling keeps big frames cheap
  for (const f of frames) {
    for (let p = 0; p < pixels; p += step) {
      const i = p * 4;
      const k = key15(f[i], f[i + 1], f[i + 2]);
      hist.set(k, (hist.get(k) ?? 0) + 1);
    }
  }
  const all: Entry[] = [];
  for (const [k, n] of hist) all.push({ r: (k >> 10) & 31, g: (k >> 5) & 31, b: k & 31, n });

  const range = (box: Entry[]) => {
    let rMin = 31, rMax = 0, gMin = 31, gMax = 0, bMin = 31, bMax = 0, total = 0;
    for (const e of box) {
      if (e.r < rMin) rMin = e.r;
      if (e.r > rMax) rMax = e.r;
      if (e.g < gMin) gMin = e.g;
      if (e.g > gMax) gMax = e.g;
      if (e.b < bMin) bMin = e.b;
      if (e.b > bMax) bMax = e.b;
      total += e.n;
    }
    const spans = [rMax - rMin, gMax - gMin, bMax - bMin];
    const channel = spans[0] >= spans[1] && spans[0] >= spans[2] ? 'r' : spans[1] >= spans[2] ? 'g' : 'b';
    return { channel, span: Math.max(...spans), total } as const;
  };

  const boxes: Entry[][] = [all];
  while (boxes.length < maxColors) {
    // Split the box that is both populous and spread out.
    let best = -1;
    let bestScore = 0;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].length < 2) continue;
      const { span, total } = range(boxes[i]);
      const score = span * total;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) break;
    const box = boxes[best];
    const { channel, total } = range(box);
    box.sort((a, b) => a[channel] - b[channel]);
    let acc = 0;
    let cut = 1;
    for (let i = 0; i < box.length - 1; i++) {
      acc += box[i].n;
      cut = i + 1;
      if (acc * 2 >= total) break;
    }
    boxes.splice(best, 1, box.slice(0, cut), box.slice(cut));
  }

  const out = new Uint8Array(Math.max(boxes.length, 1) * 3);
  boxes.forEach((box, i) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (const e of box) {
      r += e.r * e.n;
      g += e.g * e.n;
      b += e.b * e.n;
      n += e.n;
    }
    n = n || 1;
    out[i * 3] = Math.min(255, Math.round((r / n) * 8 + 4));
    out[i * 3 + 1] = Math.min(255, Math.round((g / n) * 8 + 4));
    out[i * 3 + 2] = Math.min(255, Math.round((b / n) * 8 + 4));
  });
  return out;
}

/** Palette index for every pixel of a frame (nearest colour, cached per 15-bit colour). */
function mapFrame(rgba: ArrayLike<number>, pixels: number, palette: Uint8Array, cache: Int16Array): Uint8Array {
  const n = palette.length / 3;
  const out = new Uint8Array(pixels);
  for (let p = 0; p < pixels; p++) {
    const i = p * 4;
    const k = key15(rgba[i], rgba[i + 1], rgba[i + 2]);
    let idx = cache[k];
    if (idx < 0) {
      const r = ((k >> 10) & 31) * 8 + 4;
      const g = ((k >> 5) & 31) * 8 + 4;
      const b = (k & 31) * 8 + 4;
      let bestD = Infinity;
      idx = 0;
      for (let c = 0; c < n; c++) {
        const dr = palette[c * 3] - r;
        const dg = palette[c * 3 + 1] - g;
        const db = palette[c * 3 + 2] - b;
        const d = dr * dr + dg * dg + db * db;
        if (d < bestD) {
          bestD = d;
          idx = c;
        }
      }
      cache[k] = idx;
    }
    out[p] = idx;
  }
  return out;
}

/** GIF LZW: variable code size (up to 12 bits), clear code when the table fills. Returns sub-blocked bytes. */
export function lzwEncode(indices: Uint8Array, minCodeSize: number): number[] {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  const bytes: number[] = [];
  let cur = 0;
  let shift = 0;
  let size = minCodeSize + 1;
  let next = eoi + 1;
  let table = new Map<number, number>();

  const emit = (code: number) => {
    cur |= code << shift;
    shift += size;
    while (shift >= 8) {
      bytes.push(cur & 255);
      cur >>>= 8;
      shift -= 8;
    }
  };

  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const hit = table.get(key);
    if (hit !== undefined) {
      prefix = hit;
      continue;
    }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      next = eoi + 1;
      size = minCodeSize + 1;
      table = new Map();
    } else {
      // The decoder is one entry behind, so the code size grows just before the entry that needs it.
      if (next >= 1 << size) size++;
      table.set(key, next++);
    }
    prefix = k;
  }
  emit(prefix);
  if (next < 4096 && next >= 1 << size && size < 12) size++; // the decoder grows here too, before it reads the end code
  emit(eoi);
  if (shift > 0) bytes.push(cur & 255);
  return bytes;
}

const u16 = (n: number) => [n & 255, (n >> 8) & 255];

/**
 * Encode RGBA frames (each width*height*4 long) as a looping GIF. Frames are not diffed: with 4-6 small
 * frames that costs little and keeps the output simple to decode everywhere.
 */
export function encodeGif(frames: ArrayLike<number>[], o: GifOptions): Uint8Array {
  const { width, height } = o;
  const pixels = width * height;
  if (!frames.length || width < 1 || height < 1 || width > 0xffff || height > 0xffff) throw new Error('bad gif input');
  for (const f of frames) if (f.length < pixels * 4) throw new Error('frame too small');

  const palette = buildPalette(frames, pixels, Math.max(2, Math.min(256, o.maxColors)));
  const count = palette.length / 3;
  const bits = Math.max(1, Math.ceil(Math.log2(count)));
  const tableSize = 1 << bits;
  const minCode = Math.max(2, bits);
  const cache = new Int16Array(32768).fill(-1);

  const out: number[] = [];
  out.push(...[...'GIF89a'].map((c) => c.charCodeAt(0)));
  out.push(...u16(width), ...u16(height), 0x80 | (7 << 4) | (bits - 1), 0, 0);
  for (let i = 0; i < tableSize * 3; i++) out.push(i < palette.length ? palette[i] : 0);
  // Loop forever.
  out.push(0x21, 0xff, 0x0b, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);

  const delay = Math.max(2, Math.round(o.delayMs / 10));
  for (const f of frames) {
    out.push(0x21, 0xf9, 4, 0x04, ...u16(delay), 0, 0); // keep the previous frame, no transparency
    out.push(0x2c, 0, 0, 0, 0, ...u16(width), ...u16(height), 0);
    out.push(minCode);
    const data = lzwEncode(mapFrame(f, pixels, palette, cache), minCode);
    for (let i = 0; i < data.length; i += 255) {
      const n = Math.min(255, data.length - i);
      out.push(n);
      for (let j = 0; j < n; j++) out.push(data[i + j]);
    }
    out.push(0);
  }
  out.push(0x3b);
  return Uint8Array.from(out);
}
