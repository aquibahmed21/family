// Profile pictures and photo galleries, kept in the shared content-addressed file store.
//
// A picture is stored on the server as "<sha256>_<size>" under the "family" project folder
// (family/files). Same bytes = same id, so a picture used twice is stored once. Pictures over 50 KB
// also get a small thumbnail (JPEG under 50 KB) that the tree and gallery show first; the full
// picture is fetched only when somebody opens it. Both are kept on this device after the first load.
//
// In the family JSON a person has:
//   image   a picture id (or an old-style https URL)    the profile picture
//   photos  [picture id, ...]                            the gallery
import { Files, configureFiles, store } from './files/index.ts';
import { hashBlob } from './files/hash.ts';
import { makeThumbnail, THUMB_MIN_FILE_BYTES } from './files/thumbnail.ts';
import { getSession, resolveServer, currentServerBase } from './session.js';

export const MAX_PICTURE_BYTES = 25 * 1024 * 1024;
const ID_RE = /^[0-9a-f]{64}_\d+$/;
export const isPictureId = (v) => typeof v === 'string' && ID_RE.test(v);

let configuredFor = null;
const urls = new Map();   // "thumb:<id>" | "full:<id>" -> Promise<object URL>

/** Sets the file store up for the current login and server address. */
async function ready()
{
  const s = getSession();                  // visitors (no sign-in) may look at pictures, not upload
  await resolveServer();
  const key = (s?.token ?? 'visitor') + '|' + currentServerBase();
  if (configuredFor !== key)
  {
    await configureFiles({ base: () => currentServerBase() || '', token: () => getSession()?.token ?? null, storable: true, project: 'family' });
    configuredFor = key;
  }
}

/** Uploads one picture (and its thumbnail) and returns its id. Only images are accepted. */
export async function uploadPicture(file, onProgress)
{
  if (!getSession()) throw new Error('Sign in to add pictures');
  if (!/^image\//.test(file.type)) throw new Error(file.name + ' is not a picture');
  if (file.size > MAX_PICTURE_BYTES) throw new Error(file.name + ' is bigger than 25 MB');
  await ready();
  const [id, thumb] = await Promise.all([hashBlob(file), makeThumbnail(file).catch(() => null)]);
  await Files.upload(file, onProgress, id, thumb);
  return id;
}

/**
 * An object URL for showing the picture. thumb:true gives the small one when there is one (a picture
 * of 50 KB or less is its own thumbnail). Old-style http(s) addresses are returned unchanged.
 */
export function pictureUrl(ref, { thumb = false } = {})
{
  if (!isPictureId(ref)) return Promise.resolve(/^https?:\/\//i.test(ref) ? ref : null);
  const key = (thumb ? 'thumb:' : 'full:') + ref;
  let p = urls.get(key);
  if (!p)
  {
    p = load(ref, thumb).catch(e => { urls.delete(key); throw e; });
    urls.set(key, p);
  }
  return p;
}

async function load(id, thumb)
{
  const d = await store.detail(id);
  if (d.blob) return URL.createObjectURL(d.blob);
  if (thumb && d.thumbnail) return URL.createObjectURL(d.thumbnail);
  await ready();
  if (thumb && Number(id.split('_')[1]) > THUMB_MIN_FILE_BYTES)
  {
    const t = await Files.fetchThumbnail(id).catch(() => null);
    if (t)
    {
      store.putThumbnail(id, t).catch(() => { /* kept in memory only */ });
      return URL.createObjectURL(t);
    }
  }
  return URL.createObjectURL(await Files.fetch(id));
}

/** Fills every <img data-picture="id"> under root. Marks failures so the CSS can show the placeholder. */
export function hydratePictures(root = document)
{
  root.querySelectorAll('img[data-picture]').forEach(img =>
  {
    const ref = img.dataset.picture;
    if (!ref || img.dataset.state) return;
    img.dataset.state = 'loading';
    pictureUrl(ref, { thumb: img.dataset.size !== 'full' }).then(u =>
    {
      if (!u) throw new Error('no picture');
      img.src = u;
      img.dataset.state = 'ready';
    }).catch(() => { img.dataset.state = 'failed'; img.hidden = true; img.nextElementSibling?.removeAttribute('hidden'); });
  });
}
