import { firebaseConfig } from './config.js';

export const params = new URLSearchParams(location.search);
export const $ = (s, el = document) => el.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
export const rid = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => ALPHA[b % ALPHA.length]).join('');
export const setHtml = (el, html) => { if (el && el.__h !== html) { el.__h = html; el.innerHTML = html; } };
export const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
export const pick = (arr, seed) => arr[hash(seed) % arr.length];
export const fmtPts = n => String(Math.round((n || 0) * 100) / 100).replace('.', ',');

/* ---------- opslag: Firebase of demomodus ---------- */
function localStore() {
  const KEY = 'oliebol-db';
  const bc = new BroadcastChannel(KEY);
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
  let tree = load();
  const subs = new Set();
  const parts = p => p.split('/').filter(Boolean);
  const getAt = p => { let n = tree; for (const k of parts(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n ?? null; };
  const setAt = (p, v) => {
    const ks = parts(p); let n = tree;
    for (const k of ks.slice(0, -1)) { if (typeof n[k] !== 'object' || n[k] === null) n[k] = {}; n = n[k]; }
    if (v === null || v === undefined) delete n[ks.at(-1)]; else n[ks.at(-1)] = JSON.parse(JSON.stringify(v));
  };
  const fire = () => subs.forEach(s => { const j = JSON.stringify(getAt(s.path)); if (j !== s.last) { s.last = j; s.cb(JSON.parse(j)); } });
  const commit = () => {
    try { localStorage.setItem(KEY, JSON.stringify(tree)); } catch { alert('Demomodus: opslag is vol (te veel foto\'s).'); }
    bc.postMessage(1); fire();
  };
  bc.onmessage = () => { tree = load(); fire(); };
  return {
    mode: 'demo',
    on(path, cb) { const s = { path, cb, last: JSON.stringify(getAt(path)) }; subs.add(s); queueMicrotask(() => cb(JSON.parse(s.last))); return () => subs.delete(s); },
    async set(path, v) { setAt(path, v); commit(); },
    async update(path, obj) { for (const [k, v] of Object.entries(obj)) setAt(path + '/' + k, v); commit(); },
  };
}

export async function createStore() {
  if (!firebaseConfig?.databaseURL || params.get('demo')) return localStore();
  const V = 'https://www.gstatic.com/firebasejs/10.12.2';
  const { initializeApp } = await import(`${V}/firebase-app.js`);
  const f = await import(`${V}/firebase-database.js`);
  const db = f.getDatabase(initializeApp(firebaseConfig));
  return {
    mode: 'online',
    on: (path, cb) => f.onValue(f.ref(db, path), s => cb(s.val())),
    set: (path, v) => f.set(f.ref(db, path), v),
    update: (path, obj) => f.update(path ? f.ref(db, path) : f.ref(db), obj),
  };
}

/* ---------- nakijken ---------- */
export const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\b(de|het|een|the|a|an)\b/g, ' ').replace(/\s+/g, ' ').trim();

function lev(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

// 'goed' | 'bijna' | 'fout'. Meerdere goede antwoorden scheiden met |
export function suggest(given, correct) {
  const g = norm(given);
  if (!g) return 'fout';
  let best = 'fout';
  for (const c of String(correct ?? '').split('|').map(norm).filter(Boolean)) {
    if (g === c) return 'goed';
    const m = Math.max(g.length, c.length);
    if (lev(g, c) <= Math.max(1, Math.floor(m * 0.25)) || (Math.min(g.length, c.length) >= 4 && (c.includes(g) || g.includes(c)))) best = 'bijna';
  }
  return best;
}

export const num = s => {
  const m = String(s ?? '').replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.').match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
};

export const firstAnswer = s => String(s ?? '').split('|')[0].trim();
export const sortTeams = teams => Object.entries(teams || {}).map(([id, t]) => ({ id, ...t })).sort((a, b) => (a.order || 0) - (b.order || 0));
export const teamName = t => t?.name?.trim() || `Team ${t?.order || '?'}`;
export const ranking = (teams, scores) => sortTeams(teams).map(t => ({ ...t, total: scores?.[t.id]?.total || 0, round: scores?.[t.id]?.round || 0 }))
  .sort((a, b) => b.total - a.total || (a.order || 0) - (b.order || 0));

/* ---------- humor ---------- */
export const ROAST_WRONG = [
  'Met volle overtuiging. En toch fout.',
  'Hier is over nagedacht. Dat is het pijnlijke.',
  'De oliebol was gaar, het antwoord niet.',
  'Iemand in dit team zei: "Zeker weten!"',
  'Creatief. Fout, maar creatief.',
  'De jury heeft even moeten gaan zitten.',
  'Zelfs de appelflap wist deze.',
  'Dit antwoord gaat mee naar 2027 als waarschuwing.',
  'Champagne helpt dus niet bij nadenken.',
  'Knap, zo ver ernaast.',
  'Hier wordt thuis nog over nagepraat.',
  'De buren hadden het wel goed.',
];
export const ROAST_EMPTY = [
  'Niets ingevuld. Jammer.',
  'Leeg. Net als het bord oliebollen straks.',
  'Stilte. Oorverdovende stilte.',
  'Ze waren nog aan het overleggen. Nu nog steeds.',
  'Het toetsenbord was zeker vet van de oliebollen.',
];
export const PRAISE = [
  'Kijk, zo kan het dus ook.', 'Gewoon geweten. Irritant.', 'De rest kijkt nu heel boos.',
  'Puntje erbij, ego erbij.', 'Poedersuiker op het hoofd, kennis erin.',
];
export const LAST_PLACE = ['Aangebrande oliebol', 'Platte appelflap', 'Natte sterretjes', 'Rode lantaarn'];
export const TEAM_WAIT = [
  'Niet afkijken bij de buren.', 'Oliebol erbij pakken mag.', 'Overleggen mag. Schreeuwen ook.',
  'De andere teams zijn zenuwachtiger dan jullie.',
];

/* ---------- mascotte ---------- */
export const OLIEBOL = `<svg viewBox="0 0 200 200" class="bol" aria-hidden="true">
  <ellipse cx="100" cy="182" rx="62" ry="9" fill="#000" opacity=".25"/>
  <path d="M100 38c44 0 74 28 72 70s-30 68-74 68-72-30-70-70 28-68 72-68z" fill="#b9722c"/>
  <path d="M100 38c44 0 74 28 72 70-10-26-40-38-76-36s-58 20-66 40c0-42 26-74 70-74z" fill="#d9903c"/>
  <circle cx="52" cy="120" r="9" fill="#5a3010"/><circle cx="150" cy="140" r="7" fill="#5a3010"/><circle cx="118" cy="162" r="6" fill="#5a3010"/>
  <path d="M46 70c14-26 44-36 70-32s44 20 50 40c-18-14-40-18-62-16s-42 6-58 8z" fill="#fffaf0"/>
  <circle cx="60" cy="88" r="4" fill="#fffaf0"/><circle cx="150" cy="92" r="5" fill="#fffaf0"/><circle cx="134" cy="80" r="3" fill="#fffaf0"/>
  <g fill="none" stroke="#1b1638" stroke-width="5"><circle cx="78" cy="112" r="17" fill="#fff"/><circle cx="124" cy="112" r="17" fill="#fff"/><path d="M95 112h12M61 108l-12-6M141 108l12-6"/></g>
  <circle cx="81" cy="114" r="6" fill="#1b1638"/><circle cx="121" cy="114" r="6" fill="#1b1638"/>
  <path d="M82 142q19 16 38 0" fill="none" stroke="#1b1638" stroke-width="5" stroke-linecap="round"/>
  <path d="M100 8l58 22-58 22-58-22z" fill="#1b1638"/><path d="M68 40v16q32 16 64 0V40l-32 12z" fill="#2a2356"/>
  <path d="M158 30v30" stroke="#ffc83d" stroke-width="4"/><circle cx="158" cy="64" r="6" fill="#ffc83d"/>
</svg>`;

/* ---------- grovere varianten ---------- */
export const NOBODY = [
  'Niemand goed. Schaam jullie kapot.',
  'Nul teams goed. Wat een stelletje oliedomme oliebollen.',
  'Niemand. Hoe hebben jullie ooit een diploma gehaald?',
  'Allemaal fout. De gemiddelde kleuter had dit geweten.',
  'Niemand goed. Zet die drank weg en ga je schamen.',
  'Collectief gefaald. Dit is geen quiz meer, dit is een ramp.',
  'Geen enkel team. Jullie zijn samen dommer dan apart.',
  'Niemand. De oliebol in de pan had meer hersens.',
];
export const SERIOUS = [
  'meen je dit serieus?',
  'meen je dit nou echt?',
  'is dit een grap?',
  'heb je hier voor doorgeleerd?',
  'wie heeft jou captain gemaakt?',
  'durf je dit hardop voor te lezen?',
];
ROAST_WRONG.push(
  'Hoe dom wil je het hebben? Zo dom dus.',
  'Je team schaamt zich nu al voor je.',
  'Lever die telefoon maar in.',
  'Dit is zo fout dat het bijna knap is. Bijna.',
  'Ga in de hoek staan met je oliebol.',
  'Was je moeder er maar bij geweest.',
  'Captain van niks.',
  'Volgend jaar mag je de afwas doen.',
);
ROAST_EMPTY.push(
  'Te dom om zelfs maar te gokken.',
  'Niks. Nada. Wat een laffe hap.',
  'Slapen jullie daar of zo?',
  'Zelfs een fout antwoord was beter geweest dan dit.',
);

/* ---------- teamfoto's: de captain maakt er drie ---------- */
export const MOODS = [
  { key: 'blij', label: 'Juichend', hint: 'Alsof jullie net gewonnen hebben.' },
  { key: 'sip', label: 'Verdrietig', hint: 'Alsof alles fout was. Dat komt nog.' },
  { key: 'boos', label: 'Boos', hint: 'Alsof de jury jullie heeft bestolen.' },
];
export async function photoUrl(file) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 720 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = bmp.width * s; c.height = bmp.height * s;
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}
