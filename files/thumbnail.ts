/**
 * Chat thumbnails.
 *
 *  - Image over 50 KB  → a JPEG thumbnail under 50 KB.
 *  - Video over 50 KB  → an animated GIF under 50 KB: 5 frames at equal intervals of the video.
 *  - A file of 50 KB or less needs none: the file itself is the preview.
 *  - Anything else      → none; the chat shows the default file card.
 *
 * A thumbnail is stored under "<file id>_thumbnail" (the file id is "<sha256>_<size>"), on the phone and
 * on the server (next to the file), so a receiver can show it before downloading the file.
 */
import { encodeGif } from './gif';

export const THUMB_MAX_BYTES = 50 * 1024;
/** Files up to this size get no thumbnail. */
export const THUMB_MIN_FILE_BYTES = 50 * 1024;
export const GIF_FRAMES = 5;
const GIF_DELAY_MS = 700;
/** Generating must never hold a message back for long. */
const MAKE_TIMEOUT_MS = 15_000;

export const thumbId = (fileId: string): string => `${fileId}_thumbnail`;

export type ThumbKind = 'image' | 'video';

/** Does a file of this type and size get a thumbnail? */
export function thumbKind(mime: string, size: number): ThumbKind | null {
  if (size <= THUMB_MIN_FILE_BYTES) return null;
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  return null;
}

/** Scale (w,h) so the longer side is at most max; never upscales. */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  if (w <= 0 || h <= 0) return { w: 1, h: 1 };
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

/** n moments at equal intervals through a video (the middle of each slice, so the first/last frame is not black). */
export function frameTimes(duration: number, n: number): number[] {
  if (!Number.isFinite(duration) || duration <= 0 || n < 1) return []; // streams report an unknown (infinite) length
  return Array.from({ length: n }, (_, i) => (duration * (i + 0.5)) / n);
}

/** Thumbnail bytes → a Blob with the right type (the server stores them without one). */
export function thumbBlob(bytes: ArrayBuffer | Uint8Array): Blob {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const gif = u.length > 3 && u[0] === 0x47 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x38;
  return new Blob([u as BlobPart], { type: gif ? 'image/gif' : 'image/jpeg' });
}

/** Cellular or data-saver: big automatic downloads should wait for Wi-Fi. Unknown (desktop) counts as fine. */
export function isMetered(conn: { type?: string; saveData?: boolean } | undefined): boolean {
  return !!conn && (conn.type === 'cellular' || conn.saveData === true);
}

// ── browser side ───────────────────────────────────────────────────────────

const canvasBlob = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((res) => c.toBlob(res, type, q));

function withTimeout<T>(p: Promise<T>, ms: number, onTimeout: () => void): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => (onTimeout(), resolve(null)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      () => (clearTimeout(t), resolve(null)),
    );
  });
}

/**
 * Build the thumbnail for a file about to be sent, or null (too small, other type, cannot be decoded,
 * or too slow). Never throws.
 */
export async function makeThumbnail(file: Blob, mime = file.type): Promise<Blob | null> {
  const kind = thumbKind(mime, file.size);
  if (!kind || typeof document === 'undefined') return null;
  let cancelled = false;
  const work = kind === 'image' ? imageThumb(file, () => cancelled) : videoThumb(file, () => cancelled);
  return withTimeout(work, MAKE_TIMEOUT_MS, () => (cancelled = true));
}

async function decodeImage(file: Blob): Promise<{ src: CanvasImageSource; w: number; h: number; close: () => void } | null> {
  try {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(file);
      return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
    }
  } catch {
    /* fall back to <img> (e.g. SVG) */
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => undefined };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function imageThumb(file: Blob, cancelled: () => boolean): Promise<Blob | null> {
  const img = await decodeImage(file);
  if (!img || !img.w || !img.h) return null;
  try {
    // Largest picture that still fits: longer side first, then JPEG quality.
    for (const max of [320, 256, 192, 144, 96]) {
      const { w, h } = fitSize(img.w, img.h, max);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#fff'; // JPEG has no transparency
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img.src, 0, 0, w, h);
      for (const q of [0.72, 0.55, 0.4]) {
        if (cancelled()) return null;
        const b = await canvasBlob(c, 'image/jpeg', q);
        if (b && b.size <= THUMB_MAX_BYTES) return b;
      }
    }
    return null;
  } finally {
    img.close();
  }
}

const once = (el: HTMLVideoElement, ok: string, ms: number) =>
  new Promise<void>((resolve, reject) => {
    const done = (fn: () => void) => () => (clearTimeout(t), el.removeEventListener(ok, onOk), el.removeEventListener('error', onErr), fn());
    const onOk = done(resolve);
    const onErr = done(() => reject(new Error('video error')));
    const t = setTimeout(done(() => reject(new Error(`timeout waiting for ${ok}`))), ms);
    el.addEventListener(ok, onOk);
    el.addEventListener('error', onErr);
  });

async function videoThumb(file: Blob, cancelled: () => boolean): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  try {
    v.src = url;
    await once(v, 'loadedmetadata', 8000);
    const times = frameTimes(v.duration, GIF_FRAMES);
    if (!times.length || !v.videoWidth || !v.videoHeight) return null;

    // Grab every frame once at the biggest size we might use; smaller attempts shrink these copies.
    const base = fitSize(v.videoWidth, v.videoHeight, 192);
    const shots: HTMLCanvasElement[] = [];
    for (const t of times) {
      if (cancelled()) return null;
      const seeked = once(v, 'seeked', 5000);
      v.currentTime = t;
      await seeked;
      const c = document.createElement('canvas');
      c.width = base.w;
      c.height = base.h;
      c.getContext('2d')?.drawImage(v, 0, 0, base.w, base.h);
      shots.push(c);
    }

    // Biggest picture first; fewer colours before a smaller picture is accepted only when needed.
    for (const [max, colors] of [[192, 64], [160, 64], [160, 32], [128, 32], [96, 32], [64, 32]] as const) {
      if (cancelled()) return null;
      const { w, h } = fitSize(base.w, base.h, max);
      const frames = shots.map((s) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx?.drawImage(s, 0, 0, w, h);
        return ctx ? ctx.getImageData(0, 0, w, h).data : new Uint8ClampedArray(w * h * 4);
      });
      const gif = encodeGif(frames, { width: w, height: h, delayMs: GIF_DELAY_MS, maxColors: colors });
      if (gif.length <= THUMB_MAX_BYTES) return thumbBlob(gif);
    }
    return null;
  } catch {
    return null;
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  }
}
