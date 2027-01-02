// Settings in two layers.
//   Local:  this device only, kept in localStorage under "fam_display" (the key the early script in index.html reads).
//   Family: set by an admin, kept in the tree file as `settings`, so every visitor gets it as the default.
// A local value of "default" (or none) falls back to the family value, then to the built-in one.

const KEY = 'fam_display';

export const LOCAL_DEFAULTS = {
  theme: 'auto', text: 'normal', terms: 'default', motion: 'default', compact: false,
  startView: 'default', startTree: 'default', startPerson: 'default',
  cardPics: true, cardContact: true, cardAddress: true, cardNotes: true, cardSerial: true,
  dateFormat: 'default'
};

export const FAMILY_DEFAULTS = {
  defaultView: 'last', terms: 'english', dateFormat: 'dmy', startTree: 'collapsed',
  features: { events: true, stats: true, timeline: true, news: true, suggest: true },   // older family-wide switches; see features.js
  contacts: { phone: true, email: true, address: true },
  visitors: { tree: true, photos: true }
};

let famDoc = null;
export const setFamilyDoc = (doc) => { famDoc = doc; };

export function readLocal()
{
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; }
}
export function writeLocal(obj)
{
  try { localStorage.setItem(KEY, JSON.stringify(obj)); } catch (e) { /* storage blocked */ }
}

/** The family-wide settings with every missing value filled in. */
export function familySettings(doc = famDoc)
{
  const s = (doc && doc.settings) || {};
  return {
    ...FAMILY_DEFAULTS, ...s,
    features: { ...FAMILY_DEFAULTS.features, ...(s.features || {}) },
    contacts: { ...FAMILY_DEFAULTS.contacts, ...(s.contacts || {}) },
    visitors: { ...FAMILY_DEFAULTS.visitors, ...(s.visitors || {}) }
  };
}

// What the server says is off for this person. Until it answers, only the older family-wide switches apply.
let offList = null;
export const setOff = (list) => { offList = list; };
const OVERVIEW_TABS = ['upcoming', 'events', 'stats', 'timeline', 'news'];
const switched = (name) => (offList ? !offList.includes(name) : familySettings().features[name] !== false);
/** Overview with every tab off has nothing to show, so it goes too. */
export const featureOn = (name) => switched(name) && (name !== 'overview' || OVERVIEW_TABS.some(switched));
/** The switch behind each view (the tree has none: it is always there). */
export const VIEW_FEATURES = { diagram: 'chart', relations: 'connections', columns: 'browse', list: 'directory', overview: 'overview' };
const HIDEABLE = ['chart', 'connections', 'browse', 'directory', 'overview', 'poster', 'image', 'movie', 'upcoming', 'search'];

/** Value a person gets: their own choice, else the family default, else the built-in one. */
export function effective(key)
{
  const local = readLocal();
  const fam = familySettings();
  const v = local[key];
  if (v !== undefined && v !== 'default') return v;
  if (key === 'terms') return fam.terms;
  if (key === 'dateFormat') return fam.dateFormat;
  if (key === 'startView') return fam.defaultView;
  if (key === 'startTree') return fam.startTree;
  if (key === 'startPerson') return 'last';
  if (key === 'motion') return 'normal';
  return LOCAL_DEFAULTS[key];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** y, m (1-12), d in the chosen style: dmy "5 Jan 2001", mdy "Jan 5, 2001", ymd "2001-01-05", num "05/01/2001", long "5 January 2001". */
export function formatYMD(p, style = effective('dateFormat'))
{
  if (!p) return '';
  const dd = String(p.d).padStart(2, '0'), mm = String(p.m).padStart(2, '0');
  switch (style)
  {
    case 'mdy': return `${MONTHS[p.m - 1]} ${p.d}, ${p.y}`;
    case 'ymd': return `${p.y}-${mm}-${dd}`;
    case 'num': return `${dd}/${mm}/${p.y}`;
    case 'long': return `${p.d} ${LONG[p.m - 1]} ${p.y}`;
    default: return `${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
  }
}

/** Puts every setting that CSS or the page needs onto <html>. Safe to call again after any change. */
export function applySettings()
{
  const root = document.documentElement;
  const l = readLocal();
  const set = (name, on) => { if (on) root.dataset[name] = ''; else delete root.dataset[name]; };
  if (l.theme === 'light' || l.theme === 'dark') root.dataset.theme = l.theme; else delete root.dataset.theme;
  if (l.text === 'large' || l.text === 'xlarge') root.dataset.text = l.text; else delete root.dataset.text;
  root.dataset.off = HIDEABLE.filter(name => !featureOn(name)).join(' ');
  set('reduceMotion', effective('motion') === 'reduce');
  set('compact', !!l.compact);
  set('hidePics', l.cardPics === false);
  set('hideContact', l.cardContact === false);
  set('hideAddress', l.cardAddress === false);
  set('hideNotes', l.cardNotes === false);
  set('hideSerial', l.cardSerial === false);
}
