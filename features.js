// Feature switches: fetches what is off for this person, and the screen where root and admins set it.
// The server decides (modules/features.js); this file only shows and edits.
import { serverFetch, api, getSession, currentFamily, h, overlay, status, say } from './session.js';
import { familySettings, setOff, applySettings } from './settings.js';
import { switchRow, selectRow, group, switches, ROLE_NAMES } from './extras.js';

const GROUPS = [
  ['Views', [['chart', 'Chart'], ['connections', 'Connections'], ['browse', 'Browse'], ['directory', 'Directory'], ['overview', 'Overview']]],
  ['Extras', [['poster', 'Poster'], ['image', 'Save poster'], ['movie', 'Movie']]],
  ['Events, news', [['upcoming', 'Upcoming'], ['events', 'Events'], ['stats', 'Statistics'], ['timeline', 'Timeline'], ['news', "What's new"]]],
  ['Tools', [['search', 'Search'], ['suggest', 'Suggestions'], ['share', 'Share']]]
];
const TYPES = { visitor: 'Visitor', ...ROLE_NAMES };

const cacheKey = () => { const s = getSession(); return `fam_off:${currentFamily()}:${s ? `${s.role}:${s.label}` : ''}`; };

/** Uses the last answer at once, then asks again. `changed` runs when what is shown must change. */
export function loadFeatures(changed)
{
  if (!currentFamily()) return;
  let last = null;
  try { last = localStorage.getItem(cacheKey()); } catch (e) { /* storage blocked */ }
  const use = (list) => { setOff(list); applySettings(); changed(); };
  if (last) { try { use(JSON.parse(last)); } catch (e) { last = null; } }
  serverFetch(`/public/family/${encodeURIComponent(currentFamily())}/features`)
    .then(r => (r.ok ? r.json() : null))
    .then(out =>
    {
      if (!Array.isArray(out?.off) || JSON.stringify(out.off) === last) return;
      try { localStorage.setItem(cacheKey(), JSON.stringify(out.off)); } catch (e) { /* storage blocked */ }
      use(out.off);
    })
    .catch(() => { /* offline: keep the last answer */ });
}

export async function openFeatures()
{
  const body = h('div', { class: 'auth-form set-sheet' });
  const o = overlay('Features', body);
  o.box.classList.add('set-overlay');
  const msg = status();
  const root = getSession()?.role === 'root';
  const family = `/family/${encodeURIComponent(currentFamily())}`;
  let mine, above, users;
  try
  {
    const [access, list] = await Promise.all([api(family + '/access'), api(family + '/users')]);
    mine = { roles: {}, users: {}, ...access.mine };
    above = access.above;
    users = list.filter(u => root || u.role !== 'admin');
  }
  catch (e) { say(msg, e.message); body.append(msg); return; }

  const types = Object.keys(TYPES).filter(t => root || t !== 'admin');
  const legacy = familySettings().features;
  let type = 'visitor', person = null;      // person: a user record while one person is being set

  // what applies when this screen says nothing: the type's switch for a person, else root's, else the old default
  const inherited = (key) =>
    (person ? mine.roles[person.role]?.[key] : undefined)
    ?? above?.users?.[person?.id]?.[key] ?? above?.roles?.[person?.role || type]?.[key]
    ?? legacy[key] !== false;
  const locked = (key) => !root && (above?.users?.[person?.id]?.[key] ?? above?.roles?.[person?.role || type]?.[key]) === false;

  let saving = Promise.resolve();
  const toggle = (key, on) =>
  {
    const bag = person ? mine.users : mine.roles, name = person ? person.id : type;
    const own = { ...bag[name] };
    if (on === inherited(key)) delete own[key]; else own[key] = on;
    bag[name] = own;
    saving = saving.then(() => api(family + '/access', 'PUT', mine)).then(() => say(msg, 'Saved', false), e => say(msg, e.message));
  };

  const draw = () =>
  {
    const tab = (on, label, pick) => h('button', { type: 'button', class: 'mg-tab' + (on ? ' on' : ''), onclick: () => { pick(); msg.textContent = ''; draw(); } }, label);
    const row = ([key, title]) =>
    {
      if (locked(key))
      {
        const b = switchRow(title, 'Locked', false, () => {});
        b.disabled = true;
        return b;
      }
      const own = (person ? mine.users[person.id] : mine.roles[type])?.[key];
      return switchRow(title, null, own ?? inherited(key), on => toggle(key, on));
    };
    body.replaceChildren(
      h('div', { class: 'mg-tabs ft-tabs' },
        ...types.map(t => tab(!person && type === t, TYPES[t], () => { type = t; person = null; })),
        users.length ? tab(!!person, 'Person', () => { person = person || users[0]; }) : null),
      ...(person ? [selectRow('Person', null, users.map(u => [u.id, `${u.label} · ${ROLE_NAMES[u.role]}`]), person.id, id => { person = users.find(u => u.id === id); draw(); })] : []),
      ...GROUPS.map(([title, rows]) => group(title, switches(...rows.map(row)))),
      msg);
  };
  draw();
}
