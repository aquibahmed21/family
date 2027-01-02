import { reload } from './back.js';
// Server address, login session and the account / admin dialogs.
// The server runs on a phone behind a Cloudflare quick tunnel whose address changes; a static
// pointer file always holds the current one, so it is looked up here instead of being hard-coded.
const POINTER_URL = 'https://aquibahmed21.github.io/server/server-url.json';
const SESSION_KEY = 'fam_session';
const ROOT_FAMILY_KEY = 'fam_root_family';
const PUBLIC_FAMILY_KEY = 'fam_public_family';
/** Shared wording: one place for text used by the chip, the chooser and the empty-state buttons. */
export const CHOOSE_FAMILY = 'Choose a family';
const FAMILY_NAME_KEY = 'fam_family_name';
const NOTICE_KEY = 'fam_notice';
const CACHE_PREFIX = 'familyTree2';

// Copies kept by older versions held more than a role may now see.
try { Object.keys(localStorage).filter(k => k.startsWith('familyTreeData')).forEach(k => localStorage.removeItem(k)); } catch (e) { /* storage blocked */ }

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ } }
};

// ---- server address -------------------------------------------------------------------------
let serverBase = null;

async function resolveServer(force)
{
  if (!force && serverBase) return serverBase;
  if (!force)
  {
    try { serverBase = sessionStorage.getItem('serverBase'); } catch (e) { /* ignore */ }
    if (serverBase) return serverBase;
  }
  const r = await fetch(POINTER_URL + '?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('Could not find the server (pointer HTTP ' + r.status + ')');
  const p = await r.json();
  if (!p.server_url) throw new Error('The server is offline right now');
  serverBase = String(p.server_url).replace(/\/+$/, '');
  try { sessionStorage.setItem('serverBase', serverBase); } catch (e) { /* ignore */ }
  return serverBase;
}

/** The server address already looked up (null before the first request). */
export const currentServerBase = () => serverBase;
export { resolveServer };

// ---- session --------------------------------------------------------------------------------
// Nobody has to sign in: without a session the site is read-only. A signed-in session lasts as long
// as its token (3 days, set by the server) and survives page refreshes.
function tokenExpiry(token)
{
  try
  {
    const b = String(token).split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b + '='.repeat((4 - b.length % 4) % 4))).e || 0;
  }
  catch (e) { return 0; }
}

export function getSession()
{
  let s = null;
  try { s = JSON.parse(store.get(SESSION_KEY)); } catch (e) { /* none */ }
  if (!s || !s.token) return null;
  if (tokenExpiry(s.token) < Date.now()) { clearSession(); return null; }   // 3 days are up: back to read-only
  return s;
}
function setSession(s) { store.set(SESSION_KEY, JSON.stringify(s)); }
function clearSession() { store.del(SESSION_KEY); store.del(ROOT_FAMILY_KEY); }

/** Leave a one-line message for the next page load (shown with the sign-in dialog). */
function leaveNotice(text) { try { sessionStorage.setItem(NOTICE_KEY, text); } catch (e) { /* ignore */ } }

/** The family whose tree is open: the account's own family, the one root picked, or the visitor's choice. */
export function currentFamily()
{
  const s = getSession();
  if (!s) return store.get(PUBLIC_FAMILY_KEY);
  return s.role === 'root' ? store.get(ROOT_FAMILY_KEY) : s.family;
}
/** A visitor's saved family is gone from the server: forget it so the chooser can ask again. */
export function forgetMissingFamily()
{
  if (getSession()) return false;
  store.del(PUBLIC_FAMILY_KEY); store.del(FAMILY_NAME_KEY);
  const fl = document.getElementById('familyLabel'); if (fl) fl.textContent = CHOOSE_FAMILY;
  return true;
}
export const isSignedIn = () => !!getSession();
/** Role names used by the page's CSS: viewer is called "reader" there; nobody signed in is a reader too. */
export function uiRole()
{
  const s = getSession();
  return !s ? 'reader' : s.role === 'viewer' ? 'reader' : s.role;
}
export const canWrite = () => ['writer', 'admin', 'root'].includes(getSession()?.role);
/** Signed in: the full tree. Not signed in: the public copy (same data, read-only). */
export const familyPath = () => (getSession() ? '/family/' : '/public/family/') + currentFamily();
/** Browser copy of the tree, one per family; the public copy is kept apart from the signed-in one. */
export const localKey = () => CACHE_PREFIX + (getSession() ? '' : ':public') + ':' + currentFamily();

// ---- talking to the server ------------------------------------------------------------------
/** fetch() against the current server with the login token; re-resolves the address once if it moved. */
export async function serverFetch(path, options = {}, { auth = true } = {})
{
  const attempt = async force =>
  {
    const base = await resolveServer(force);
    const headers = { ...(options.headers || {}) };
    const s = getSession();
    if (auth && s) headers.Authorization = 'Bearer ' + s.token;
    const res = await fetch(base + path, { ...options, headers });
    // Cloudflare answers 530/502 when the old tunnel address is gone
    if (res.status === 530 || res.status === 502) throw new Error('tunnel ' + res.status);
    return res;
  };
  let res;
  try { res = await attempt(false); } catch (e) { res = await attempt(true); }
  if (res.status === 401 && auth && getSession())
  {
    // PIN or role changed, user removed, or the token ran out: fall back to read-only and ask to sign in again
    clearSession();
    purgePrivateCaches();
    leaveNotice('Your session ended. Please sign in again.');
    reload();
    throw new Error('login required');
  }
  return res;
}

/** JSON in, JSON out; throws an Error carrying the server's message. */
export async function api(path, method = 'GET', body)
{
  const res = await serverFetch(path, body === undefined ? { method } : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let out = null;
  try { out = await res.json(); } catch (e) { /* no body */ }
  if (!res.ok) throw new Error(out?.error || 'server answered ' + res.status);
  return out;
}

// ---- tiny DOM helper (text is always set as text, never as HTML) -----------------------------
export function h(tag, props, ...kids)
{
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {}))
  {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}

/** `leave` may hold back the person's own closing (X, outside tap): it resolves true to let it happen. */
export function overlay(title, body, { closable = true, onClose, leave } = {})
{
  const close = () => { box.remove(); onClose?.(); };
  const dismiss = leave ? async () => { if (await leave()) close(); } : close;
  const box = h('div', { class: 'auth-overlay', role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'auth-card' },
      h('div', { class: 'auth-head' }, h('h2', {}, title), closable ? h('button', { class: 'auth-x', type: 'button', 'aria-label': 'Close', onclick: dismiss }, '×') : null),
      body));
  if (closable) box.addEventListener('click', e => { if (e.target === box) dismiss(); });
  document.body.append(box);
  return { box, close };
}

/** For text that goes into an HTML string: everything people typed must pass through this. */
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const status = () => h('p', { class: 'auth-msg', role: 'status' });
export const say = (el, text, bad = true) => { el.textContent = text; el.classList.toggle('ok', !bad); };

// ---- login ----------------------------------------------------------------------------------
/** The full-tree copies kept in this browser: gone when somebody signs out, so the next visitor cannot read them. */
function purgePrivateCaches()
{
  try
  {
    for (const k of Object.keys(localStorage))
      if (k.startsWith(CACHE_PREFIX + ':') && !k.startsWith(CACHE_PREFIX + ':public:')) localStorage.removeItem(k);
  }
  catch (e) { /* storage blocked */ }
}

let loginBox = null;

/** The sign-in dialog. Optional: closing it leaves the site read-only. */
const pinInput = (placeholder) => h('input', { class: 'auth-input usr-pin', type: 'text', inputmode: 'numeric', placeholder, autocomplete: 'off', required: true });

/** `invite` ({ name }) pre-fills the name from an invite link. */
export function showLogin(message, invite)
{
  if (loginBox) { say(loginBox.msg, message || ''); return; }
  const msg = status();
  const id = h('input', { class: 'auth-input', placeholder: 'Family or name', value: store.get(PUBLIC_FAMILY_KEY) || '', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true });
  const pin = pinInput('PIN');
  const who = h('input', { class: 'auth-input', placeholder: 'Name', autocomplete: 'name', hidden: true });   // shown only when several people share a PIN
  const go = h('button', { class: 'auth-btn', type: 'submit' }, 'Sign in');
  if (invite?.name) { who.value = invite.name; who.hidden = false; }
  const form = h('form', { class: 'auth-form' }, id, pin, who, go, msg);
  form.addEventListener('submit', async e =>
  {
    e.preventDefault();
    go.disabled = true; say(msg, '');
    try
    {
      const r = await serverFetch('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id.value, pin: pin.value, user: who.value }) }, { auth: false });
      const out = await r.json().catch(() => ({}));
      if (r.status === 409) { who.hidden = false; who.focus(); say(msg, 'Name needed'); go.disabled = false; return; }
      if (!r.ok) throw new Error(out.error || 'sign-in failed (' + r.status + ')');
      setSession({ token: out.token, role: out.role, family: out.family, familyName: out.familyName, label: out.label, person: out.person ?? null });
      // root keeps looking at the family that was already open
      if (out.role === 'root' && !store.get(ROOT_FAMILY_KEY) && store.get(PUBLIC_FAMILY_KEY)) store.set(ROOT_FAMILY_KEY, store.get(PUBLIC_FAMILY_KEY));
      reload();            // start fresh in the new role
    }
    catch (err) { say(msg, err.message); go.disabled = false; pin.value = ''; (who.hidden ? pin : who).focus(); }
  });
  const o = overlay('Sign in', form, { onClose: () => { loginBox = null; } });
  loginBox = { close: o.close, msg };
  if (message) say(msg, message);
  setTimeout(() => (id.value ? pin : id).focus(), 50);
}

export function logout(notice)
{
  clearSession();
  purgePrivateCaches();
  if (typeof notice === "string" && notice) leaveNotice(notice);
  reload();
}

// ---- family chooser (read-only visitors and root) -------------------------------------------
/** Everybody may see the list of family names; picking one opens that family. */
export async function openFamilyChooser(blocking = false)
{
  const msg = status();
  const list = h('div', { class: 'acct-actions' }, h('p', { class: 'auth-hint' }, 'Loading…'));
  const body = h('div', { class: 'auth-form acct' }, list, msg);
  const o = overlay(CHOOSE_FAMILY, body, { closable: !blocking });
  try
  {
    const r = await serverFetch('/public/families', {}, { auth: false });
    if (!r.ok) throw new Error('server answered ' + r.status);
    const fams = await r.json();
    const create = getSession()?.role === 'root' ? [action('plus', 'New family', openNewFamily)] : [];   // root only
    if (!fams.length) { list.replaceChildren(...create, h('p', { class: 'auth-hint' }, 'No families')); return o; }
    const pick = (f) =>
    {
      const s = getSession();
      store.set(s?.role === 'root' ? ROOT_FAMILY_KEY : PUBLIC_FAMILY_KEY, f.id);
      store.set(FAMILY_NAME_KEY, f.name);
      reload();
    };
    // Only one family exists: nothing to choose, open it straight away
    if (blocking && fams.length === 1) { pick(fams[0]); return o; }
    list.replaceChildren(...create, ...fams.map(f => action('people-roof', f.name, () => pick(f))));
  }
  catch (err) { list.replaceChildren(); say(msg, 'Could not load the families: ' + err.message); }
  return o;
}

/** A small dialog: some fields, one button. `submit` may throw; its message is shown under the button. */
function formDialog(title, fields, label, submit)
{
  const go = h('button', { class: 'auth-btn', type: 'submit' }, label);
  const msg = status();
  const form = h('form', { class: 'auth-form' }, ...fields, go, msg);
  const o = overlay(title, form);
  form.addEventListener('submit', async e =>
  {
    e.preventDefault(); go.disabled = true; say(msg, '');
    try { await submit({ msg, close: o.close }); }
    catch (err) { say(msg, err.message); go.disabled = false; }
  });
  setTimeout(() => fields[0].focus(), 50);
}
const nameInput = (value = '') => h('input', { class: 'auth-input', placeholder: 'Family name', maxlength: 80, value, autocomplete: 'off', required: true });

/** Root only: a family starts as just a name. The server makes the id; root can then open it and add PINs. */
function openNewFamily()
{
  const name = nameInput();
  formDialog('New family', [name], 'Create', async () =>
  {
    const out = await api('/families', 'POST', { name: name.value.trim() });
    store.set(ROOT_FAMILY_KEY, out.id); store.set(FAMILY_NAME_KEY, name.value.trim());
    reload();                  // open the new family
  });
}

function openRenameFamily(id)
{
  const name = nameInput(store.get(FAMILY_NAME_KEY) || id);
  formDialog('Rename family', [name], 'Save', async () =>
  {
    await api('/family/' + encodeURIComponent(id), 'PATCH', { name: name.value.trim() });
    store.set(FAMILY_NAME_KEY, name.value.trim());
    reload();
  });
}

/** Removes the family with its tree, photos and history, so the name has to be typed first. */
function openDeleteFamily(id)
{
  const current = store.get(FAMILY_NAME_KEY) || id;
  const name = nameInput();
  name.placeholder = 'Type ' + current;
  formDialog('Delete family', [name], 'Delete', async () =>
  {
    if (name.value.trim() !== current) throw new Error('Name differs');
    await api('/family/' + encodeURIComponent(id), 'DELETE');
    [ROOT_FAMILY_KEY, PUBLIC_FAMILY_KEY, FAMILY_NAME_KEY, CACHE_PREFIX + ':' + id].forEach(store.del);
    reload();
  });
}

function openChangePin()
{
  const current = pinInput('Current PIN'), next = pinInput('New PIN');
  formDialog('Change PIN', [current, next], 'Save', async ({ msg, close }) =>
  {
    const out = await api('/auth/change-pin', 'POST', { current: current.value, pin: next.value });
    setSession({ ...getSession(), token: out.token });   // the old token stops working with the old PIN
    say(msg, 'PIN changed', false);
    setTimeout(close, 900);
  });
}

// ---- header chips + dialogs -----------------------------------------------------------------
export function mountAccountUI()
{
  const s = getSession();
  const btn = document.getElementById('acctBtn');
  const famBtn = document.getElementById('familyBtn');
  if (btn)
  {
    document.getElementById('acctLabel').textContent = s ? `${s.label} · ${s.role}` : 'Sign in';
    btn.querySelector('i').className = 'fas ' + (s ? 'fa-user-circle' : 'fa-right-to-bracket');
    btn.title = s ? 'Account' : 'Sign in';
    btn.hidden = false;
    btn.onclick = s ? openAccount : () => showLogin();
  }
  // read-only visitors and root choose which family they are looking at
  if (famBtn && (!s || s.role === 'root'))
  {
    const fam = currentFamily();
    document.getElementById('familyLabel').textContent = fam ? (store.get(FAMILY_NAME_KEY) || fam) : CHOOSE_FAMILY;
    famBtn.hidden = false;
    famBtn.onclick = () => openFamilyChooser(false);
  }
  let notice = null;
  try { notice = sessionStorage.getItem(NOTICE_KEY); sessionStorage.removeItem(NOTICE_KEY); } catch (e) { /* ignore */ }
  if (notice) showLogin(notice);
}

function row(...cells) { return h('div', { class: 'auth-row' }, ...cells); }
const btn = (text, fn, cls = '') => h('button', { type: 'button', class: 'auth-btn small ' + cls, onclick: fn }, text);

const icon = (name) => h('i', { class: 'fas fa-' + name });
// A full-width action row: icon, label, chevron
const action = (iconName, text, fn, cls = '') =>
  h('button', { type: 'button', class: 'acct-action ' + cls, onclick: fn },
    h('span', { class: 'acct-action-ico' }, icon(iconName)),
    h('span', { class: 'acct-action-txt' }, text),
    icon('chevron-right'));

export function openAccount()
{
  const s = getSession();
  if (!s) return;
  const msg = status();
  const body = h('div', { class: 'auth-form acct' });
  const o = overlay('Account', body);
  const fam = s.role === 'root' ? currentFamily() : s.family;
  const famName = s.role === 'root' ? (fam || 'All families') : (s.familyName || s.family);
  const initial = (s.label || '?').trim().charAt(0).toUpperCase();

  const actions = [
    ['writer', 'admin', 'root'].includes(s.role) && fam ? action(s.role === 'writer' ? 'clock-rotate-left' : 'inbox', s.role === 'writer' ? 'History' : 'Suggestions & history', () => { o.close(); import('./extras.js').then(m => m.openManage()); }) : null,
    action('key', 'Change PIN', () => { o.close(); openChangePin(); }),
    s.role === 'root' ? action('people-roof', 'Switch family', () => { o.close(); openFamilyChooser(false); }) : null,
    (s.role === 'root' || s.role === 'admin') && fam ? action('pen', 'Rename family', () => { o.close(); openRenameFamily(fam); }) : null,
    s.role === 'root' && fam ? action('trash', 'Delete family', () => { o.close(); openDeleteFamily(fam); }, 'danger') : null
  ].filter(Boolean);

  body.append(
    h('div', { class: 'acct-profile' },
      h('span', { class: 'acct-avatar' }, initial),
      h('div', { class: 'acct-who' },
        h('strong', {}, s.label || 'Signed in'),
        h('div', { class: 'acct-tags' },
          h('span', { class: 'acct-role ' + s.role }, s.role),
          famName ? h('span', { class: 'acct-fam' }, icon('people-roof'), famName) : null))),
    h('div', { class: 'acct-actions' }, ...actions),
    action('right-from-bracket', 'Log out', logout, 'danger'),
    msg);
}

/** A shared link names a family (?family=id): open that one, unless somebody is signed in to another. */
export function adoptSharedFamily(id)
{
  if (!id || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)) return;
  const s = getSession();
  if (!s) { if (store.get(PUBLIC_FAMILY_KEY) !== id) { store.set(PUBLIC_FAMILY_KEY, id); store.set(FAMILY_NAME_KEY, id); } }
  else if (s.role === 'root') store.set(ROOT_FAMILY_KEY, id);
}
