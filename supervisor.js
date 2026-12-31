import { params, $, esc, rid, hash, setHtml, createStore, suggest, num, firstAnswer, sortTeams, teamName, ranking, fmtPts, OLIEBOL, MOODS } from './common.js';

let gid = params.get('g'), key = params.get('k');
if (!gid || !key) {
  const saved = JSON.parse(localStorage.getItem('oliebol-sup') || 'null');
  gid = saved?.gid || rid(6); key = saved?.key || rid(12);
  history.replaceState(null, '', `?g=${gid}&k=${key}`);
}
if (!params.get('demo')) localStorage.setItem('oliebol-sup', JSON.stringify({ gid, key }));

const store = await createStore();
const P = `pub/${gid}`, S = `secret/${gid}/${key}`;
const st = { pub: {}, sec: {}, tab: ({ setup: 'teams' })[params.get('tab') || localStorage.getItem('oliebol-tab')] || params.get('tab') || localStorage.getItem('oliebol-tab') || 'teams', menu: false, meer: false };
const app = $('#app');

const base = location.href.replace(/[^/]*$/, '').split('?')[0];
const teamLink = (tid, code = st.pub.teams?.[tid]?.code) => `${base}team.html?g=${gid}&t=${tid}${code ? '&c=' + code : ''}`;
// knoppen om een link (opnieuw) te sturen, te vernieuwen of een toestel vrij te geven
function linkTools(t) {
  const link = teamLink(t.id), who = t.captain || 'captain';
  const wa = 'https://wa.me/?text=' + encodeURIComponent(`Jouw link voor De Paco Ciao Kwis: ${link}`);
  const tried = st.pub.blocked?.[t.id];
  return `<div class="row">
      <button data-act="copy" data-v="${esc(link)}">Kopieer link voor ${esc(who)}</button>
      <a class="btn" target="_blank" rel="noopener" href="${esc(wa)}">WhatsApp</a>
      <button class="ghost" data-act="newlink" data-tid="${t.id}">Nieuwe link</button>
      ${t.dev ? `<button class="ghost" data-act="release" data-tid="${t.id}">Toestel vrijgeven</button>` : ''}
    </div>
    <p class="devstate ${tried ? 'warn' : ''}">${t.dev ? 'Gekoppeld aan één toestel.' : 'Nog geen toestel gekoppeld.'}${tried ? ' ⚠ Een tweede toestel probeerde mee te doen en is geweigerd.' : ''}</p>`;
}
const screenLink = `${base}scherm.html?g=${gid}`;

const toast = msg => { const t = $('#toast'); t.textContent = msg; t.className = 'show'; clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 2200); };
const teams = () => sortTeams(st.pub.teams);
const questions = () => Object.values(st.sec.questions || {}).sort((a, b) => a.round - b.round || a.nr - b.nr);
// eerst de rest van de gekozen ronde, daarna de eerste vraag die nog niet geweest is
const nextQ = () => { const open = questions().filter(q => !st.sec.done?.[q.id]); return open.find(q => q.round === st.pub.ronde) || open[0]; };
// vragen waar je naar terug kunt bladeren, in de volgorde waarin ze gespeeld zijn: alles wat geweest is, plus de vraag die nu loopt
// de eindstand komt na de laatste ronde, ook als er onderweg een vraag is overgeslagen; niet als een hele ronde nog moet
const einde = () => {
  if (!nextQ()) return true;
  const qs = questions(), klaar = q => !!st.sec.done?.[q.id], laatste = Math.max(...qs.map(q => q.round));
  return st.pub.q?.round === laatste && qs.every(q => q.round !== laatste || klaar(q)) && qs.every(q => qs.some(x => x.round === q.round && klaar(x)));
};
const seenQs = () => questions().filter(q => st.sec.done?.[q.id] || (q.id === st.pub.q?.id && !['lobby', 'round'].includes(st.pub.state?.phase)))
  .sort((a, b) => playedAt(a) - playedAt(b));
const playedAt = q => { const d = st.sec.done?.[q.id]; return d ? +d : Infinity; };
const answerOf = (qid, tid) => st.pub.answers?.[qid]?.[tid] || {};

/* ---------- nakijken ---------- */
function suggestion(q, tid, part) {
  const given = answerOf(q.id, tid)[part];
  if (part === 'a' && q.type === 'benadering') {
    const target = num(q.answer), mine = num(given);
    if (mine === null || target === null) return 'fout';
    const diffs = teams().map(t => num(answerOf(q.id, t.id).a)).filter(n => n !== null).map(n => Math.abs(n - target));
    return Math.abs(mine - target) === Math.min(...diffs) ? 'goed' : 'fout';
  }
  return suggest(given, part === 'a' ? q.answer : q.answerB);
}
// true / false / undefined (nog niet gekeurd). Leeg antwoord is altijd fout.
function verdict(q, tid, part) {
  const j = st.sec.judg?.[q.id]?.[tid]?.[part];
  if (j !== undefined && j !== null) return j;
  return String(answerOf(q.id, tid)[part] ?? '').trim() ? undefined : false;
}
const partsOf = q => q.textB ? ['a', 'b'] : ['a'];
// wat er geldt: jouw keuze, en anders het voorstel. Bij twijfel (bijna goed) blijft het open tot jij kiest.
const oordeel = (q, tid, p) => { const v = verdict(q, tid, p); if (v !== undefined) return v; const s = suggestion(q, tid, p); return s === 'bijna' ? undefined : s === 'goed'; };
const allJudged = q => teams().every(t => partsOf(q).every(p => oordeel(q, t.id, p) !== undefined));
const pointsFor = (q, tid) => (verdict(q, tid, 'a') ? +q.points || 0 : 0) + (q.textB && verdict(q, tid, 'b') ? +q.pointsB || 0 : 0);

// extra: straf- en extra punten van de jury ({ tid, pts, t }), tellen mee in het totaal
function calcScores(doneIds, round, extra = st.sec.extra) {
  const scores = {};
  for (const t of teams()) {
    let total = 0, r = 0;
    for (const qid of doneIds) { const q = st.sec.questions[qid]; if (!q) continue; const p = pointsFor(q, t.id); total += p; if (q.round === round) r += p; }
    for (const x of Object.values(extra || {})) if (x.tid === t.id) total += +x.pts || 0;
    scores[t.id] = { total, round: r };
  }
  return scores;
}

/* ---------- vragen inlezen ---------- */
const secs = v => { if (v === '' || v == null) return null; const s = String(v).trim(); if (s.includes(':')) { const [m, x] = s.split(':'); return (+m) * 60 + (+x); } const n = parseFloat(s.replace(',', '.')); return isNaN(n) ? null : n; };
const yes = v => /^(ja|j|yes|y|1|true|x)$/i.test(String(v ?? '').trim());
function rowsToQuestions(rows) {
  const out = {}; const count = {};
  for (const raw of rows) {
    const r = {}; for (const [k, v] of Object.entries(raw)) r[String(k).toLowerCase().trim().replace(/[\s-]+/g, '_')] = v;
    const text = String(r.vraag ?? '').trim(); if (!text) continue;
    // kolom "nummer": 101 is ronde 1 vraag 1, 201 is ronde 2 vraag 1. De oude kolommen ronde en nr werken ook nog.
    const code = parseInt(r.nummer) || 0;
    const round = code >= 100 ? Math.floor(code / 100) : parseInt(r.ronde) || 1; count[round] = (count[round] || 0) + 1;
    const nr = code >= 100 ? code % 100 || count[round] : parseInt(r.nr) || count[round];
    const music = String(r.muziek ?? '').trim();
    let type = String(r.soort ?? r.type ?? '').toLowerCase().trim();
    type = type.startsWith('ben') ? 'benadering' : (music || type.startsWith('muz')) ? 'muziek' : 'open';
    const id = `r${round}q${nr}`;
    const pts = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? 1 : n; };
    out[id] = { id, round, nr, type, text, answer: String(r.antwoord ?? '').trim(), points: pts(r.punten),
      textB: String(r.vraag_b ?? '').trim(), answerB: String(r.antwoord_b ?? '').trim(), pointsB: pts(r.punten_b),
      music, start: secs(r.start) || 0, end: secs(r.eind), loop: yes(r.loop), note: String(r.notitie ?? '').trim(), show: /^(ja|j|1|true|yes|x)$/i.test(String(r.tonen ?? r.in_beeld ?? '').trim()), ...parseLink(r.link || r.video || r.youtube || r.spotify) };
    // extra kolommen: geluid en beeld van de video, en het fragment dat je na de vraag laat horen
    const q = out[id], nee = v => /^(nee|n|no|0|false|uit)$/i.test(String(v ?? '').trim());
    if (nee(r.geluid)) q.mute = true;
    if (yes(r.beeld)) q.sound = false; else if (nee(r.beeld)) q.sound = true;
    const na = String(r.na_muziek ?? '').trim(), naLink = parseLink(r.na_link).video;
    if (na) q.aMusic = na;
    if (naLink) q.aVideo = naLink;
    if (nee(r.na_beeld)) q.aSound = true;
    if (secs(r.na_start) != null) q.aStart = secs(r.na_start);
    if (secs(r.na_eind) != null) q.aEnd = secs(r.na_eind);
    if (String(r.foto ?? '').trim()) q.photoFile = String(r.foto).trim();
  }
  return splitFollowUps(out);
}
// Een vervolgvraag is gewoon de volgende vraag: eigen nummer, eigen STOP, eigen punten.
function splitFollowUps(qs) {
  const res = {}, count = {};
  const add = q => { q.nr = count[q.round] = (count[q.round] || 0) + 1; q.id = `r${q.round}q${q.nr}`; res[q.id] = q; };
  for (const q of Object.values(qs).sort((a, b) => a.round - b.round || a.nr - b.nr)) {
    const { textB, answerB, pointsB } = q;
    add({ ...q, textB: '', answerB: '', pointsB: 1 });
    if (textB) add({ ...q, type: 'open', text: textB, answer: answerB, points: pointsB, textB: '', answerB: '', pointsB: 1, music: '', video: null, spotify: null, start: 0, end: null, loop: false, note: 'Vervolgvraag' });
  }
  return res;
}
// Tekstformaat: "1-2 Muziekvraag: Titel van de plaat?   (Africa)   Toto   [africa.mp3 30-45 loop]"
function textToQuestions(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(\d+)\s*-\s*(\d+)\s+(.*)$/); if (!m) continue;
    const round = +m[1], nr = +m[2]; let rest = m[3], note = '', spec = '';
    rest = rest.replace(/\[([^\]]*)\]\s*$/, (_, s) => { spec = s.trim(); return ''; }).trim();
    const mus = rest.match(/^muziekvraag\s*(?:\(([^)]*)\))?\s*:\s*/i);
    if (mus) { rest = rest.slice(mus[0].length); if (mus[1]) note = mus[1].trim(); }
    const a = rest.match(/^(.*?)\s*\(([^()]*)\)\s*(.*)$/);
    const textQ = (a ? a[1] : rest).trim(); if (!textQ) continue;
    if (a?.[3]) note = [note, a[3].trim()].filter(Boolean).join(' · ');
    const q = { id: `r${round}q${nr}`, round, nr, type: mus ? 'muziek' : 'open', text: textQ, answer: a ? a[2].trim() : '', points: 1, textB: '', answerB: '', pointsB: 1,
      music: mus ? `${round}-${nr}.mp3` : '', start: 0, end: null, loop: false, note };
    if (spec) { const p = spec.split(/\s+/); const u = p.find(x => /^https?:/i.test(x)); if (u) Object.assign(q, parseLink(u)); const f = p.find(x => !/^https?:/i.test(x) && /\.\w{2,4}$/.test(x)); if (f) q.music = f; const r = p.find(x => /^[\d:.,]+-[\d:.,]*$/.test(x)); if (r) { const [s, e] = r.split('-'); q.start = secs(s) || 0; q.end = secs(e); } q.loop = p.some(x => /^loop$/i.test(x)); if (p.some(x => /^(stil|mute)$/i.test(x))) q.mute = true; }
    out[q.id] = q;
  }
  return out;
}
// Uploaden wist niet wat je in de app bij een vraag hebt ingesteld. Zelfde vraag en antwoord = zelfde vraag, ook met een ander nummer.
const FRAG = ['music', 'video', 'spotify', 'start', 'end', 'loop', 'mute', 'sound'], NA = ['aMusic', 'aVideo', 'aStart', 'aEnd', 'aSound'];
function behoudApp(nieuw, oud) {
  const sleutel = q => `${q.text}|${q.answer}`.toLowerCase().replace(/\s+/g, ' ').trim(), oudBij = Object.fromEntries(oud.map(q => [sleutel(q), q]));
  const neem = (q, o, velden) => { for (const f of velden) if (o[f] == null) delete q[f]; else q[f] = o[f]; };
  let n = 0;
  for (const q of Object.values(nieuw)) {
    const o = oudBij[sleutel(q)]; if (!o) continue;
    const tijd = x => !!(x.start || x.end || x.loop), media = x => !!(x.music || x.video || x.spotify), na = x => !!(x.aMusic || x.aVideo || x.aStart != null || x.aEnd);
    let iets = false;
    // tijden of loop alleen in de app: dan heb jij dit fragment daar ingesteld en blijft het zoals het is
    if (media(o) && !tijd(q) && (tijd(o) || (!media(q) && !na(q)))) { neem(q, o, FRAG); iets = true; }
    if (na(o) && !na(q)) { neem(q, o, NA); iets = true; }
    if ((o.photo || o.photoFile) && (!q.photoFile || q.photoFile === o.photoFile)) { neem(q, o, ['photo', 'photoFile']); iets = true; }
    if (iets) n++;
  }
  return n;
}
// YouTube-link -> video-id, Spotify-link -> link (die opent de supervisor zelf)
function parseLink(s) {
  s = String(s ?? '').trim();
  const y = s.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/);
  if (y) return { video: y[1] };
  if (/^https?:\/\/open\.spotify\.com\//i.test(s)) return { spotify: s };
  return {};
}
// bij muziekvragen staat "alleen geluid" standaard aan, tenzij de supervisor het uitzet
const toonVink = q => `<label class="toon"><input type="checkbox" data-toon="${q.id}" ${q.show ? 'checked' : ''}> vraag in beeld</label>`;
const soundOnly = q => q.sound ?? q.type === 'muziek';
const HEAD = ['ronde', 'nr', 'type', 'vraag', 'antwoord', 'punten', 'vraag_b', 'antwoord_b', 'punten_b', 'muziek', 'start', 'eind', 'loop', 'notitie', 'link', 'tonen'];
const DEMO = [
  [1, 1, 'open', 'Welke stad is de hoofdstad van Australië?', 'Canberra', 1, '', '', '', '', '', '', ''],
  [1, 2, 'open', 'Wie schilderde De Nachtwacht?', 'Rembrandt|Rembrandt van Rijn', 1, 'In welk jaar was het schilderij af?', '1642', 2, '', '', '', ''],
  [1, 3, 'benadering', 'Hoeveel oliebollen eet Nederland rond oud en nieuw? (in miljoenen)', '130', 2, '', '', '', '', '', '', ''],
  [2, 1, 'muziek', 'Welke artiest hoor je?', 'ABBA', 1, 'En welk nummer?', 'Happy New Year', 1, 'abba.mp3', 12, 22, 'ja'],
  [2, 2, 'open', 'Hoeveel minuten duurt een voetbalwedstrijd zonder blessuretijd?', '90|negentig', 1, '', '', '', '', '', '', ''],
];
const toRows = aoa => aoa.map(r => Object.fromEntries(HEAD.map((h, i) => [h, r[i]])));
// alle velden van een vraag als Excel-rij; een foto bij de vraag past niet in Excel en blijft in de app
const HEAD_UIT = ['nummer', 'soort', 'vraag', 'antwoord', 'punten', 'notitie', 'tonen', 'muziek', 'link', 'start', 'eind', 'loop', 'geluid', 'beeld', 'na_muziek', 'na_link', 'na_start', 'na_eind', 'na_beeld', 'foto'];
const jn = v => v ? 'ja' : 'nee';
const naVideo = q => q.aVideo || (!q.aMusic && q.video); // speelt het fragment na de vraag van YouTube
const rijVan = q => [q.round * 100 + q.nr, q.type, q.text, q.answer, q.points, q.note || '', jn(q.show), q.music || '', q.video ? `https://youtu.be/${q.video}` : q.spotify || '', q.start || '', q.end || '', q.loop ? 'ja' : '',
  q.video ? jn(!q.mute) : '', q.video ? jn(!soundOnly(q)) : '', q.aMusic || '', q.aVideo ? `https://youtu.be/${q.aVideo}` : '', q.aStart ?? '', q.aEnd || '', naVideo(q) ? jn(!q.aSound) : '', q.photoFile || ''];
function downloadExcel(qs, naam) { const ws = XLSX.utils.aoa_to_sheet([HEAD_UIT, ...qs.map(rijVan)]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'vragen'); XLSX.writeFile(wb, naam); }
// welk fragment het scherm moet spelen: 'frag' is het fragment bij de vraag, 'na' het fragment na de vraag (met het antwoord erin)
function musicCmd(q, mode) {
  const n = Date.now();
  if (mode === 'na') {
    const eigen = q.aVideo || q.aMusic, start = q.aStart != null ? q.aStart : eigen ? 0 : q.start || 0, end = q.aEnd || 0;
    if (q.aVideo || (!q.aMusic && q.video)) return { cmd: 'video', id: q.aVideo || q.video, start, end, loop: false, sound: !!q.aSound, mute: false, n };
    if (q.aMusic || q.music) return { cmd: 'play', file: q.aMusic || q.music, start, end, loop: false, n };
    return null;
  }
  if (q.video) return { cmd: 'video', id: q.video, start: q.start || 0, end: q.end || 0, loop: !!q.loop, sound: !!soundOnly(q), mute: !!q.mute, n };
  if (q.music) return { cmd: 'play', file: q.music, start: q.start || 0, end: q.end || 0, loop: !!q.loop, n };
  return null;
}
const heeftNa = q => !!(q.music || q.video || q.aMusic || q.aVideo);

/* ---------- foto's ---------- */
async function toDataUrl(file) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 720 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = bmp.width * s; c.height = bmp.height * s;
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}

/* ---------- schermen ---------- */
function setupHtml() {
  const started = !!st.pub.meta?.started, qs = questions();
  const perRound = {}; qs.forEach(q => perRound[q.round] = (perRound[q.round] || 0) + 1);
  return `
  <section class="card">
    <h2>Groot scherm</h2>
    <p class="hint">Open deze link op de laptop aan de tv. Daar speelt ook de muziek.</p>
    <div class="row"><input readonly value="${esc(screenLink)}"><button data-act="copy" data-v="${esc(screenLink)}">Kopieer</button><a class="btn" target="_blank" href="${esc(screenLink)}">Open</a></div>
  </section>
  <section class="card">
    <h2>Teams <span class="count">${teams().length}</span></h2>
    ${teams().map(t => `
      <div class="team">
        <div class="team-head"><span class="nr">${t.order}</span>
          <input data-field="name" data-tid="${t.id}" value="${esc(t.name || '')}" placeholder="Teamnaam (vult de captain in)" ${started ? 'readonly' : ''}>
          ${started ? '' : `<button class="ghost danger" data-act="delteam" data-tid="${t.id}" title="Verwijder team">✕</button>`}
        </div>
        <input data-field="captain" data-tid="${t.id}" value="${esc(t.captain || '')}" placeholder="Naam van de teamcaptain">
        <input data-field="members" data-tid="${t.id}" value="${esc(t.members || '')}" placeholder="Namen van de overige teamleden">
        ${linkTools(t)}
        <div class="row">
          <label class="btn">📷 Reservefoto<input type="file" accept="image/*" capture="environment" data-photo="${t.id}" hidden></label>
        </div>
        <div class="review">${MOODS.map(m => { const src = st.pub.photos?.[t.id]?.[m.key], ok = st.pub.photook?.[t.id]?.[m.key];
          return `<div class="rv ${src ? (ok ? 'ok' : 'wait') : 'none'}"><b>${m.label}</b>${src ? `<img src="${src}" alt="">
            <div class="jbtn"><button class="ok ${ok ? 'on' : ''}" data-act="okphoto" data-tid="${t.id}" data-pid="${m.key}" title="Goedkeuren">✓</button><button class="no" data-act="delphoto" data-tid="${t.id}" data-pid="${m.key}" title="Afkeuren en verwijderen">✕</button></div>` : '<span class="cam">nog geen foto</span>'}</div>`; }).join('')}</div>
        <div class="thumbs">${Object.entries(st.pub.photos?.[t.id] || {}).filter(([pid]) => !MOODS.some(m => m.key === pid)).map(([pid, src]) => `<span><img src="${src}" alt=""><button data-act="delphoto" data-tid="${t.id}" data-pid="${pid}">✕</button></span>`).join('')}</div>
      </div>`).join('')}
    ${started ? '' : '<button data-act="addteam" class="wide">+ Team toevoegen</button>'}
  </section>
  <section class="card">
    <h2>Vragen <span class="count">${qs.length}</span></h2>
    <p class="hint">${qs.length ? Object.entries(perRound).map(([r, n]) => `Ronde ${r}: ${n}`).join(' · ') : 'Nog geen vragen geladen.'}</p>
    <div class="row">
      <label class="btn">Upload vragen (Excel of .txt)<input type="file" accept=".xlsx,.xls,.csv,.txt" data-upload hidden></label>
      <button data-act="template">Download sjabloon</button>
      <button class="ghost" data-act="demo">Voorbeeldvragen</button>
    </div>
    ${qs.length ? `<details><summary>Bekijk de vragen</summary><ol class="qlist">${qs.map(q => `<li>${toonVink(q)} <b>R${q.round}.${q.nr}</b> ${esc(q.text)} <i>${esc(firstAnswer(q.answer))}</i> <span class="tag">${fmtPts(q.points)} pt</span>${q.textB ? ` <span class="tag">B: ${esc(firstAnswer(q.answerB))} · ${fmtPts(q.pointsB)} pt</span>` : ''}${q.type !== 'open' ? ` <span class="tag">${q.type}${q.music ? ' ♪ ' + esc(q.music) : ''}</span>` : ''}</li>`).join('')}</ol></details>` : ''}
  </section>
  <section class="card">
    <button class="wide" data-act="restart">↺ Spel opnieuw starten</button>
    <p class="hint">Handig bij het testen: teams, foto's en vragen blijven staan. Alleen de antwoorden, de punten en de stand worden gewist.</p>
    <button class="ghost danger" data-act="reset">Alles wissen en opnieuw beginnen</button>
  </section>`;
}

/* ---------- vragenbeheer ---------- */
const vast = q => !!st.sec.done?.[q.id] || (st.pub.meta?.started && st.pub.q?.id === q.id && !['lobby', 'round', 'standings', 'final'].includes(st.pub.state?.phase));
const mediaIcons = q => `${q.video ? '▶' : q.music ? '♪' : ''}${q.photo || q.photoFile ? ' ▣' : ''}${q.aMusic || q.aVideo ? ' ↪' : ''}`;
function vragenHtml() {
  const qs = questions();
  if (st.edit && st.sec.questions?.[st.edit]) return editHtml(st.sec.questions[st.edit]);
  const rounds = [...new Set(qs.map(q => q.round))];
  return `<section class="card"><h2>Vragen <span class="count">${qs.length}</span></h2>
      <p class="hint">Tik op een vraag om hem te bewerken. ♪ mp3 · ▶ YouTube · ▣ foto · ↪ eigen fragment na de vraag</p>
      <div class="row"><button data-act="newq">+ Nieuwe vraag</button>
        <label class="btn">Upload (Excel of .txt)<input type="file" accept=".xlsx,.xls,.csv,.txt" data-upload hidden></label>
        <button data-act="export" ${qs.length ? '' : 'disabled'}>Download als Excel</button>
        <button class="ghost" data-act="template">Leeg sjabloon</button><button class="ghost" data-act="demo">Voorbeeldvragen</button></div></section>
    ${rounds.map(r => { const rq = qs.filter(q => q.round === r); return `<section class="card"><h2>Ronde ${r} <span class="count">${rq.length}</span></h2>
      <div class="vlijst">${rq.map(q => `<button class="vrij ${st.sec.done?.[q.id] ? 'klaar' : ''}" data-act="edit" data-q="${q.id}"><b>${q.nr}</b><span>${esc(q.text)}<i>${esc(firstAnswer(q.answer))}</i></span><em>${mediaIcons(q)}</em></button>`).join('')}</div>
      <button class="ghost wide" data-act="newq" data-r="${r}">+ Vraag in ronde ${r}</button></section>`; }).join('')}`;
}
function editHtml(q) {
  const all = questions(), i = all.findIndex(x => x.id === q.id), id = q.id, lock = vast(q);
  const rounds = [...new Set([...all.map(x => x.round), Math.max(0, ...all.map(x => x.round)) + 1])].sort((a, b) => a - b);
  const inRound = all.filter(x => x.round === q.round), pos = inRound.findIndex(x => x.id === id);
  const link = q.video ? `https://youtu.be/${q.video}` : q.spotify || '', aLink = q.aVideo ? `https://youtu.be/${q.aVideo}` : '';
  const F = (label, field, val, ph = '') => `<label class="veld">${label}<input type="text" data-e="${field}" data-id="${id}" value="${esc(val ?? '')}" placeholder="${esc(ph)}"></label>`;
  const K = (label, field, val, ph = '') => `<label class="veld kort">${label}<input type="text" inputmode="decimal" data-e="${field}" data-id="${id}" value="${esc(val ?? '')}" placeholder="${esc(ph)}"></label>`;
  const C = (label, field, on) => `<label class="vink"><input type="checkbox" data-e="${field}" data-id="${id}" ${on ? 'checked' : ''}> ${label}</label>`;
  return `<button class="ghost wide" data-act="editoff">← Alle vragen</button><div class="row blader"><button data-act="edit" data-q="${all[i - 1]?.id || ''}" ${i > 0 ? '' : 'disabled'}>◀ Vorige</button><b>Ronde ${q.round} · vraag ${q.nr}</b><button data-act="edit" data-q="${all[i + 1]?.id || ''}" ${i < all.length - 1 ? '' : 'disabled'}>Volgende ▶</button></div>
    <section class="card bewerk"><h2>Vraag</h2>
      ${F('Vraag', 'text', q.text)}${F('Antwoord (meerdere goede antwoorden met | ertussen)', 'answer', q.answer)}${F('Notitie voor jezelf', 'note', q.note)}
      <div class="row">${K('Punten', 'points', q.points)}
        <label class="veld kort">Soort<select data-e="type" data-id="${id}">${['open', 'muziek', 'benadering'].map(t => `<option ${q.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      ${C('Vraag in beeld op het scherm', 'show', q.show)}</section>
    <section class="card bewerk"><h2>Fragment bij de vraag</h2>
      ${F('Mp3-bestand (naam in de muziekmap)', 'music', q.music, 'bijvoorbeeld 1-2.mp3')}${mp3Knop(q, 'musicPick')}${F('YouTube-link (gaat voor op de mp3)', 'link', link, 'plak hier een link')}
      <div class="row">${K('Start (sec)', 'start', q.start || '', '0')}${K('Eind (sec)', 'end', q.end || '', 'tot einde')}</div>
      ${C('Herhalen (loop)', 'loop', q.loop)}
      ${q.video ? C('Geluid aan', 'geluid', !q.mute) + C('Beeld tonen', 'beeld', !soundOnly(q)) : ''}
      <div class="row speel"><button data-act="test" data-q="${id}" ${q.music || q.video ? '' : 'disabled'}>▶ Test op scherm</button><button data-act="stopmusic">■ Stop</button></div></section>
    <section class="card bewerk"><h2>Fragment na de vraag</h2>
      <p class="hint">Dit speel je na STOP, met het antwoord erin. Laat mp3 en link leeg om hetzelfde nummer te gebruiken, met een eigen start en eind.</p>
      ${F('Mp3-bestand', 'aMusic', q.aMusic, q.music ? 'zelfde: ' + q.music : 'bijvoorbeeld antwoord.mp3')}${mp3Knop(q, 'aMusicPick')}${F('YouTube-link (gaat voor op de mp3)', 'aLink', aLink, q.video ? 'zelfde video' : 'plak hier een link')}
      <div class="row">${K('Start (sec)', 'aStart', q.aStart ?? '', q.aMusic || q.aVideo ? '0' : 'zelfde start')}${K('Eind (sec)', 'aEnd', q.aEnd || '', 'tot einde')}</div>
      ${naVideo(q) ? C('Beeld tonen', 'naBeeld', !q.aSound) : ''}
      <div class="row speel"><button data-act="test" data-q="${id}" data-na="1" ${heeftNa(q) ? '' : 'disabled'}>▶ Test op scherm</button><button data-act="stopmusic">■ Stop</button></div></section>
    <section class="card bewerk"><h2>Foto bij de vraag</h2>
      ${F('Fotobestand (naam in de map op de schermlaptop)', 'photoFile', q.photoFile, 'bijvoorbeeld 101.jpg')}
      <p class="hint">Of kies hieronder een foto vanaf dit toestel. In de Excel komt alleen de naam: zet de foto dus ook in de map op de schermlaptop.</p>
      ${q.photo ? `<img class="qfotoklein" src="${q.photo}" alt=""><div class="row"><label class="btn">Andere foto<input type="file" accept="image/*" data-e="photo" data-id="${id}" hidden></label><button class="ghost danger" data-act="delqphoto" data-q="${id}">Foto weghalen</button></div>`
        : `<label class="btn">Foto kiezen<input type="file" accept="image/*" data-e="photo" data-id="${id}" hidden></label>`}</section>
    <section class="card bewerk"><h2>Plaats</h2>
      ${lock ? '<p class="hint">Deze vraag is al gespeeld of loopt nu. Verplaatsen en verwijderen kan niet meer.</p>' : `
      <div class="row"><label class="veld kort">Ronde<select data-e="round" data-id="${id}">${rounds.map(r => `<option value="${r}" ${r === q.round ? 'selected' : ''}>${r}${all.some(x => x.round === r) ? '' : ' (nieuw)'}</option>`).join('')}</select></label>
        <button data-act="moveq" data-q="${id}" data-d="-1" ${pos > 0 ? '' : 'disabled'}>▲ Eerder</button><button data-act="moveq" data-q="${id}" data-d="1" ${pos < inRound.length - 1 ? '' : 'disabled'}>▼ Later</button></div>
      <button class="ghost danger wide" data-act="delq" data-q="${id}">Vraag verwijderen</button>`}</section>
    <button class="wide" data-act="editoff">← Alle vragen</button>`;
}
// nummers in een ronde weer netjes 1, 2, 3 maken (zonder de vraag die weggaat)
const renum = (round, zonder) => { const up = {}; questions().filter(x => x.round === round && x.id !== zonder).forEach((x, i) => { if (x.nr !== i + 1) up[`${x.id}/nr`] = i + 1; }); return up; };

// alleen de naam van de gekozen mp3 wordt bewaard; het bestand zelf staat in de muziekmap op de schermlaptop
const mp3Knop = (q, field) => `<label class="btn">♪ Kies mp3<input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg" data-e="${field}" data-id="${q.id}" hidden></label>`;
function musicHtml(q) {
  const link = q.video ? `https://youtu.be/${q.video}` : q.spotify || '';
  return `<div class="music">${q.video ? '<b>▶ YouTube-fragment</b>' : ''}
    <label class="grow">Mp3 <input type="text" data-e="music" data-id="${q.id}" value="${esc(q.music || '')}" placeholder="naam in de muziekmap"></label>${mp3Knop(q, 'musicPick')}
    <label class="grow">YouTube- of Spotify-link${q.music && q.video ? ' (gaat voor op de mp3)' : ''} <input type="text" data-q="link" value="${esc(link)}" placeholder="plak hier een link"></label>
    ${q.music || q.video ? `<label>start <input type="number" min="0" step="1" data-q="start" value="${q.start || 0}"></label>
    <label>eind <input type="number" min="0" step="1" data-q="end" value="${q.end || ''}" placeholder="–"></label>
    <label><input type="checkbox" data-q="loop" ${q.loop ? 'checked' : ''}> loop</label>
    ${q.video ? `<label><input type="checkbox" data-e="geluid" data-id="${q.id}" ${q.mute ? '' : 'checked'}> Geluid aan</label><label><input type="checkbox" data-e="beeld" data-id="${q.id}" ${soundOnly(q) ? '' : 'checked'}> Beeld tonen</label>` : ''}` : ''}
    ${q.spotify ? `<a class="btn" target="_blank" rel="noopener" href="${esc(q.spotify)}">Open in Spotify (speelt op dit toestel)</a>` : ''}</div>`;
}

function judgeHtml(q) {
  return teams().map(t => `<div class="jrow"><div class="jteam">${esc(teamName(t))}</div>
    ${partsOf(q).map(p => {
      const given = String(answerOf(q.id, t.id)[p] ?? '').trim(), v = oordeel(q, t.id, p);
      return `<div class="jpart">${q.textB ? `<span class="ab">${p.toUpperCase()}</span>` : ''}
        <span class="ans ${given ? '' : 'empty'}">${given ? esc(given) : 'leeg'}</span>
        ${v === undefined ? '<span class="tag bijna">bijna goed?</span>' : ''}
        <span class="jbtn"><button class="ok ${v === true ? 'on' : ''}" data-act="judge" data-tid="${t.id}" data-p="${p}" data-v="1">✓</button><button class="no ${v === false ? 'on' : ''}" data-act="judge" data-tid="${t.id}" data-p="${p}" data-v="0">✗</button></span>
      </div>`;
    }).join('')}</div>`).join('');
}

function gameHtml() {
  const { pub, sec } = st, qs = questions(), phase = pub.state?.phase || 'lobby';
  if (!qs.length || !teams().length) return `<section class="card center"><p>Nog geen teams of vragen.</p><button class="wide" data-tab="teams">Teams</button><button class="wide" data-tab="vragen">Vragen</button></section>`;
  if (!pub.meta?.started) {
    const todo = teams().filter(t => MOODS.some(m => !(pub.photos?.[t.id]?.[m.key] && pub.photook?.[t.id]?.[m.key])));
    return `<section class="card center">
      ${todo.length ? `<p class="devstate warn">Foto's nog niet klaar: ${todo.map(t => esc(teamName(t))).join(', ')}</p><button class="wide" data-tab="teams">Foto's keuren</button>` : ''}
      <div class="klokrij">${pub.countdown?.end ? `<button data-act="cdstop">Stop aftelklok</button>` : `<input id="cdmin" type="number" min="1" step="1" value="10"><span>min</span><button data-act="cdstart">Start aftelklok</button>`}</div>
      </section>
      <button class="big go" data-act="${todo.length ? 'forcestart' : 'start'}">Start spel</button>`;
  }
  if (st.view && seenQs().some(q => q.id === st.view)) return viewHtml(sec.questions[st.view]);
  const cur = pub.q && sec.questions?.[pub.q.id], next = nextQ();
  if (sec.hold && cur) return `<section class="card"><p class="hint">Deze eerdere vraag staat nu op het scherm.</p><p class="qtext">${esc(cur.text)}</p><p class="qans">${esc(cur.answer.replaceAll('|', ' / '))}</p>
      ${cur.music || cur.video ? '<div class="row speel"><button data-act="fragment">▶ Speel fragment</button><button data-act="stopmusic">■ Stop</button></div>' : ''}</section>
      <button class="big go" data-act="resume">Verder met het spel</button>`;
  const roundShown = phase === 'round' && pub.state.round === next?.round;
  const firstOfRound = next && !qs.some(q => q.round === next.round && sec.done?.[q.id]);
  const nextBtn = !next || (firstOfRound && !roundShown) ? '' : `<button class="big go" data-act="show">Start vraag ${next.round}.${next.nr}</button>`;
  const lastOfRound = cur && sec.done?.[cur.id] && (!next || next.round !== cur.round);
  const after = lastOfRound ? `<button class="big go" data-act="go">Toon de ${einde() ? 'eindstand' : 'stand'}</button>${einde() && next ? '<button class="ghost wide" data-act="go" data-tussen="1">Nog niet klaar: toon de tussenstand</button>' : ''}` : nextBtn || rondesHtml(next, roundShown);
  const loopt = !!pub.q?.fotoAan || ['play', 'video'].includes(pub.music?.cmd);
  const mis = pub.meldscherm ? `<p class="devstate warn">Het grote scherm meldt: ${esc(pub.meldscherm)}</p>` : '';
  const speel = q => !(q.music || q.video || q.photo || q.photoFile) ? '' : loopt
    ? '<div class="row speel"><button data-act="fragaan">↻ Opnieuw</button><button data-act="fraguit">■ Fragment uit</button></div>' + mis
    : '<div class="row speel"><button class="go" data-act="fragaan">▶ Start fragment</button></div>';
  const speelNa = q => heeftNa(q) ? `<div class="row speel"><button data-act="play">▶ Antwoordfragment</button>${q.music || q.video ? '<button data-act="fragment">↻ Herhaal fragment</button>' : ''}<button data-act="stopmusic">■ Muziek uit</button></div>` + mis : '';
  // alles om de vraag in te stellen zit dicht, onderaan; bij de volgende vraag staat het vanzelf weer dicht
  const instellen = q => `<button class="ghost wide meerknop" data-act="meer">${st.meer === q.id ? '▴ Sluiten' : '▾ Antwoord en instellingen'}</button>${st.meer === q.id ? `<section class="card meer">
      ${antw(q)}
      ${toonVink(q)}
      <label>punten <input type="number" step="0.5" min="0" data-pts="points" value="${q.points}"></label>
      ${musicHtml(q)}
      <div class="row"><label class="btn">▣ ${q.photo || q.photoFile ? 'Andere foto' : 'Kies foto'}<input type="file" accept="image/*" data-e="photo" data-id="${q.id}" hidden></label>${q.photo || q.photoFile ? `<button class="ghost danger" data-act="delqphoto" data-q="${q.id}">Foto weghalen</button>` : ''}</div>${blader}</section>` : ''}`;
  const antw = q => `<p class="qans">${esc(q.answer.replaceAll('|', ' / '))}${q.textB ? ' · B: ' + esc(String(q.answerB || '').replaceAll('|', ' / ')) : ''}</p>${q.note ? `<p class="qnote">${esc(q.note)}</p>` : ''}`;
  const puntenKnop = '<button class="ghost wide" data-act="juryopen">± Straf- of extra punten</button>';
  const blader = seenQs().some(q => q.id !== cur?.id || phase === 'lobby' || phase === 'round') ? '<button class="ghost wide" data-act="view">◀ Terugbladeren</button>' : '';

  if (phase === 'lobby' || phase === 'round' || phase === 'standings' || !cur) return (phase === 'standings' && einde() ? '<button class="big go" data-act="go">Toon de eindstand</button>' : '') + (next ? nextBtn : '<section class="card center"><h2>Afgelopen</h2></section>') + rondesHtml(next, roundShown) + (phase === 'standings' ? puntenKnop : '') + blader + '<button class="ghost danger wide" data-act="restart">↺ Start spel opnieuw</button>';
  if (phase === 'question') return `<section class="card qbox">
      <p class="qtext">${esc(cur.text)}</p>${cur.textB ? `<p class="qtext sub">B: ${esc(cur.textB)}</p>` : ''}${speel(cur)}</section>
    <section class="card binnen" id="binnen"></section>
    <button class="big stop" data-act="stop">STOP</button>${instellen(cur)}`;
  if (phase === 'closed') { const ready = allJudged(cur); return `<section class="card">${antw(cur)}${speelNa(cur)}${judgeHtml(cur)}</section>
      <button class="big go" data-act="reveal" ${ready ? '' : 'disabled'}>${ready ? 'Toon antwoord' : 'Kies eerst ✓ of ✗'}</button>${blader}`; }
  if (phase === 'answer') return `${heeftNa(cur) ? `<section class="card">${antw(cur)}${speelNa(cur)}</section>` : ''}<button class="big shame" data-act="wrong">Toon foute antwoorden</button>${after}${puntenKnop}${blader}`;
  if (phase === 'wrong') return (heeftNa(cur) ? `<section class="card">${speelNa(cur)}</section>` : '') + after + puntenKnop + blader;
  if (phase === 'drum') return `<button class="big go" data-act="go">GO! Toon de stand</button>`;
  if (next) return `<section class="card center"><h2>Afgelopen</h2><p class="hint">Niet alle vragen zijn gespeeld. Je kunt hieronder nog verder.</p></section>${rondesHtml(next, roundShown)}<button class="ghost danger wide" data-act="restart">↺ Start spel opnieuw</button>`;
  return `<section class="card center"><h2>Afgelopen</h2></section><button class="big go" data-act="restart">↺ Start spel opnieuw</button>`;
}

// live wat de teams intypen; apart van de rest, zodat STOP en de keuzevensters niet verspringen terwijl er getypt wordt
function binnenHtml() {
  const q = st.pub.q, l = teams().map(t => ({ t, a: answerOf(q.id, t.id) })), n = l.filter(x => x.a.sent).length;
  return `<p class="teller ${n === l.length ? 'klaar' : ''}">${n === l.length ? 'Iedereen is klaar' : `${n} van ${l.length} klaar`}</p>` + l.map(({ t, a }) => {
    const tekst = [a.a, a.b].filter(Boolean).join(' / ');
    return `<div class="live ${a.sent ? 'sent' : ''}"><span>${esc(teamName(t))}</span><b>${a.sent ? '✓ klaar' : tekst ? 'typt…' : ''}</b><i>${tekst ? esc(tekst) : '–'}</i></div>`;
  }).join('');
}
const vulBinnen = () => { const el = $('#binnen'); if (el && st.pub.q) setHtml(el, binnenHtml()); };

// een knop per ronde, om zelf te kiezen welke ronde begint
function rondesHtml(next, roundShown) {
  const nrs = [...new Set(questions().map(q => q.round))];
  return `<section class="card rondes"><h2>Rondes</h2>${nrs.map(r => {
    const qs = questions().filter(q => q.round === r), n = qs.filter(q => st.sec.done?.[q.id]).length, nu = roundShown && r === next?.round, klaar = n === qs.length;
    return `<div class="ronde"><b>Ronde ${r}</b><span>${klaar ? 'klaar ✓' : nu ? 'staat klaar' : n ? `${n} van ${qs.length} geweest` : `${qs.length} ${qs.length === 1 ? 'vraag' : 'vragen'}`}</span>
      ${klaar || nu ? '' : `<button class="${r === next?.round ? 'go' : ''}" data-act="round" data-r="${r}">${n ? 'Verder' : 'Start'}</button>`}</div>`;
  }).join('')}</section>`;
}
// terugbladeren: alleen jij ziet dit, het scherm en de teams merken er niets van
function viewHtml(q) {
  const list = seenQs(), i = list.findIndex(x => x.id === q.id), done = !!st.sec.done?.[q.id], live = st.pub.state?.phase === 'question';
  return `<section class="card qbox"><p class="hint">Terugbladeren · ronde ${q.round} vraag ${q.nr}${done ? '' : ' · loopt nu'}</p>
      <p class="qtext">${esc(q.text)}</p><p class="qans">${esc(q.answer.replaceAll('|', ' / '))}</p>${q.note ? `<p class="qnote">${esc(q.note)}</p>` : ''}
      ${done ? judgeHtml(q) : ''}</section>
    <div class="row"><button data-act="goto" data-q="${list[i - 1]?.id || ''}" ${i > 0 ? '' : 'disabled'}>◀ Vorige</button><button data-act="goto" data-q="${list[i + 1]?.id || ''}" ${i < list.length - 1 ? '' : 'disabled'}>Volgende ▶</button></div>
    ${done ? `<button class="wide" data-act="again" data-q="${q.id}" ${live ? 'disabled' : ''}>Toon weer op het scherm</button>
    <button class="wide" data-act="replay" data-q="${q.id}" ${live ? 'disabled' : ''}>Speel deze vraag opnieuw</button>${live ? '<p class="hint">Dat kan pas na STOP van de lopende vraag.</p>' : ''}` : ''}
    <button class="big go" data-act="viewoff">Verder met het spel</button>`;
}

// alles wat je tijdens het spel zelden nodig hebt staat in het menu
const plusMin = n => (n > 0 ? '+' : '−') + fmtPts(Math.abs(n));
// open zolang er niets anders op het scherm is gezet
const juryOpen = () => !!st.pub.jury?.open && st.pub.jury.n > Math.max(st.pub.state?.n || 0, st.pub.juke?.n || 0);
function standHtml() {
  const vraagLoopt = st.pub.state?.phase === 'question', gekozen = st.pub.teams?.[st.puntTeam] ? st.puntTeam : '', n = st.puntAantal || 1;
  const lijst = Object.entries(st.sec.extra || {}).sort((a, b) => b[1].t - a[1].t);
  const stand = `<section class="card"><h2>Stand</h2><ol class="rank">${ranking(st.pub.teams, st.pub.scores).map(t => `<li>${esc(teamName(t))}<b>${fmtPts(t.total)}</b></li>`).join('')}</ol></section>`;
  return `${juryOpen() ? '' : stand}
    <section class="card"><h2>Straf- en extra punten</h2>
      ${vraagLoopt ? '<p class="devstate warn">Er loopt een vraag. Punten geven kan na STOP.</p>' : ''}
      ${!juryOpen() ? `<button class="big go" data-act="juryopen" ${vraagLoopt ? 'disabled' : ''}>± Straf- of extra punten</button>
      <p class="hint">De video start meteen op het grote scherm. Intussen kies jij het team en de punten.</p>` : `<p class="hint">De video staat op het grote scherm. De punten verschijnen als hij klaar is.</p>
      <div class="keuze">${teams().map(t => `<button class="${t.id === gekozen ? 'go' : ''}" data-act="puntteam" data-tid="${t.id}">${esc(teamName(t))}</button>`).join('')}</div>
      <div class="keuze vast">${[1, 2, 3, 5, 10].map(x => `<button class="${x === n ? 'go' : ''}" data-act="puntaantal" data-n="${x}">${x}</button>`).join('')}</div>
      <div class="keuze twee"><button class="straf" data-act="punten" data-soort="straf" ${gekozen ? '' : 'disabled'}>Strafpunten −${n}</button><button class="extra" data-act="punten" data-soort="extra" ${gekozen ? '' : 'disabled'}>Extra punten +${n}</button></div>
      ${gekozen ? '' : '<p class="hint">Kies eerst een team.</p>'}
      <button class="ghost wide" data-act="jurydicht">Sluiten zonder punten</button>`}</section>
    ${juryOpen() ? stand : ''}
    ${lijst.length ? `<section class="card"><h2>Gegeven</h2>${lijst.map(([id, x]) => `<div class="ronde"><b>${plusMin(x.pts)}</b><span>${esc(teamName(st.pub.teams?.[x.tid]))} · ${new Date(x.t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}</span><button class="ghost" data-act="puntweg" data-id="${id}">Ongedaan maken</button></div>`).join('')}</section>` : ''}`;
}
// jukebox: YouTube-links uit de eigen lijst en de mp4's uit de map op het scherm
const mmss = x => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;
const jukeLijst = () => [
  ...Object.entries(st.sec.juke || {}).sort((a, b) => a[1].t - b[1].t).map(([id, j]) => ({ key: id, titel: j.titel, meta: 'YouTube' + (j.start || j.end ? ` · ${mmss(j.start || 0)} tot ${j.end ? mmss(j.end) : 'het einde'}` : ''), eigen: true, cmd: { soort: 'yt', id: j.video, start: j.start || 0, end: j.end || 0 } })),
  ...String(st.pub.eindinfo?.videos || '').split('|').filter(f => f && f !== st.pub.eind?.file).map(f => ({ key: 'f:' + f, titel: f.replace(/\.\w+$/, ''), meta: 'Video uit de map', cmd: { soort: 'mp4', file: f } })),
];
// een clip of fragment starten zet karaoke uit
const kUit = () => { if (st.pub.karaoke?.on) store.update(`${P}/karaoke`, { on: false }); };
const jukeAan = () => st.pub.juke?.cmd === 'play';
function jukeHtml() {
  const j = st.pub.juke, l = jukeLijst();
  return `<section class="card"><h2>Jukebox</h2>
      ${j?.fout ? `<p class="devstate warn">${esc(j.fout)}</p>` : ''}
      ${l.length ? l.map(x => { const nu = jukeAan() && j.key === x.key; return `<div class="ronde juke ${nu ? (j.fout ? 'nu mis' : 'nu') : ''}"><span><b>${esc(x.titel)}</b><small>${nu ? (j.fout ? 'Speelt niet' : 'Speelt nu') : esc(x.meta)}</small></span>
        ${x.eigen ? `<button class="ghost" data-act="jukeweg" data-k="${esc(x.key)}" aria-label="Verwijder ${esc(x.titel)}">✕</button>` : ''}
        ${nu ? '<button class="jstop" data-act="jukestop">■ Stop</button>' : `<button class="go" data-act="jukespeel" data-k="${esc(x.key)}">▶ Start</button>`}</div>`; }).join('') : '<p class="hint">Nog geen clips. Plak hieronder een YouTube-link, of zet mp4\'s in de map op het scherm.</p>'}</section>
    <button class="big stop jukestop" data-act="jukestop">■ Stop jukebox</button>
    <section class="card"><h2>Clip toevoegen</h2>
      <input id="jlink" placeholder="YouTube-link" inputmode="url" autocomplete="off">
      <input id="jtitel" placeholder="Titel (mag leeg)" autocomplete="off">
      <div class="keuze twee"><input id="jstart" placeholder="Start, bijv. 0:07" autocomplete="off"><input id="jeind" placeholder="Eind, bijv. 0:20" autocomplete="off"></div>
      <button class="wide" data-act="jukeerbij">Toevoegen</button></section>`;
}
function linksHtml() {
  return `<section class="card"><h2>Groot scherm</h2>
      <div class="row"><input readonly value="${esc(screenLink)}"><button data-act="copy" data-v="${esc(screenLink)}">Kopieer</button><a class="btn" target="_blank" href="${esc(screenLink)}">Open</a></div></section>
    <section class="card"><h2>Links en toestellen</h2>
      ${teams().map(t => `<div class="team"><div class="jteam">${esc(teamName(t))}</div>${linkTools(t)}</div>`).join('')}</section>`;
}
function pageHtml() {
  if (st.tab === 'game') return gameHtml();
  if (st.tab === 'stand') return standHtml();
  if (st.tab === 'links') return linksHtml();
  if (st.tab === 'karaoke') return karaokeHtml();
  if (st.tab === 'eind') return eindHtml();
  if (st.tab === 'juke') return jukeHtml();
  const [, , teamsSec, vragenSec, resetSec] = setupHtml().split(/(?=<section class="card">)/);
  return st.tab === 'vragen' ? vragenHtml() + (st.edit ? '' : resetSec) : teamsSec;
}
function eindHtml() {
  const e = st.pub.eind || {}, i = st.pub.eindinfo || {}, vids = String(i.videos || '').split('|').filter(Boolean);
  const dur = e.file && i.file === e.file ? +i.dur || 0 : 0, test = e.test && Date.now() < e.test + (dur || 600) * 1000;
  const lokaal = t => { const d = new Date(t), p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
  const kl = t => new Date(t).toLocaleString('nl-NL', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return `<section class="card"><h2>Aftelvideo</h2>
    <p class="hint">De video start vanzelf op jouw starttijd en speelt helemaal uit. Zet de video in dezelfde map als de muziek en kies die map op het scherm.</p>
    ${vids.length ? vids.map(v => `<button class="wide ${e.file === v ? 'go' : 'ghost'}" data-act="eindkies" data-f="${esc(v)}">${e.file === v ? '✓ ' : ''}${esc(v)}</button>`).join('') : '<p class="devstate warn">Het scherm heeft nog geen video in de gekozen map gevonden.</p>'}
    ${e.file ? `<label class="veld">Starttijd<input id="eindstart" type="datetime-local" step="1" value="${e.start ? lokaal(e.start) : ''}"></label>
      ${e.start ? `<p class="qmeta">${e.on ? 'Start' : 'Staat nog uit · start'} ${kl(e.start)}${dur ? ` · duurt ${mmss(dur)}` : ''}</p>` : '<p class="devstate warn">Vul een starttijd in. Zonder starttijd start de video niet.</p>'}
      ${test ? '<button class="wide" data-act="eindteststop">■ Stop test</button>' : '<button class="ghost wide" data-act="eindtest">Test: start over 10 seconden</button>'}` : ''}</section>
    ${e.file ? `<button class="big ${e.on ? '' : 'go'}" data-act="eindaan" ${e.on || e.start ? '' : 'disabled'}>${e.on ? '■ Aftelvideo uitzetten' : '▶ Aftelvideo klaarzetten'}</button>` : ''}`;
}
function karaokeHtml() {
  const k = st.pub.karaoke || {}, z = k.zoom || 1;
  if (!k.on) return `<section class="card center"><h2>Karaoke</h2>
    <p class="hint">Het scherm toont een venster van de schermlaptop in een kader, bijvoorbeeld Spotify met de songtekst. Het geluid komt gewoon uit Spotify.</p></section>
    <button class="big go" data-act="karaoke" data-on="1">🎤 Start karaoke</button>`;
  return `<section class="card center"><h2>Karaoke staat aan</h2>
    <p class="hint">Het venster kiezen hoeft maar één keer, op de schermlaptop. Daarna kun je wisselen tussen kwis en karaoke.</p>
    <p class="qmeta">Uitsnede: ${Math.round(z * 100)}%</p>
    <div class="row"><button data-act="kzoom" data-d="-0.1">− Kleiner</button><button data-act="kzoom" data-d="0.1">+ Groter</button></div>
    <div class="row"><button data-act="kschuif" data-x="5">←</button><button data-act="kschuif" data-y="5">↑</button><button data-act="kschuif" data-y="-5">↓</button><button data-act="kschuif" data-x="-5">→</button></div>
    <button class="ghost wide" data-act="kreset">Hele venster tonen</button>
    <div class="row"><button data-act="kkleur">${k.kleur ? 'Maak zwart-wit' : 'Toon Spotify-kleuren'}</button>${k.kleur ? '' : '<button data-act="kcontrast" data-d="-0.5">Zachter</button><button data-act="kcontrast" data-d="0.5">Harder</button>'}</div></section>
    <button class="big" data-act="karaoke" data-on="">■ Stop karaoke</button>`;
}
function statusText() {
  const { pub } = st, ph = pub.state?.phase || 'lobby', q = pub.q;
  if (st.tab !== 'game') return { teams: 'Teams', vragen: 'Vragen', links: 'Links', stand: 'Stand', karaoke: 'Karaoke', eind: 'Aftelvideo', juke: 'Jukebox' }[st.tab] || '';
  if (!pub.meta?.started) return 'Voor de start';
  if (ph === 'round') return `Ronde ${pub.state.round}`;
  if (ph === 'drum' || ph === 'standings') return 'Stand';
  if (ph === 'final') return 'Eindstand';
  return q && ph !== 'lobby' ? `Ronde ${q.round} · vraag ${q.nr}` : 'Spel';
}
// vaste balk: wat staat er op het scherm
function balkHtml() {
  const nu = jukeAan() ? 'juke' : st.pub.karaoke?.on ? 'karaoke' : st.pub.zwart ? 'zwart' : 'kwis';
  const bk = (b, label) => `<button data-act="beeld" data-b="${b}" class="${nu === b ? 'on' : ''} ${b === 'juke' && st.tab === 'juke' ? 'open' : ''}">${label}</button>`;
  return bk('zwart', 'Zwart') + bk('kwis', 'Spel') + bk('karaoke', 'Karaoke') + bk('juke', 'Jukebox');
}
function menuHtml() {
  const ph = st.pub.state?.phase, terug = st.pub.meta?.started && !st.sec.hold && !st.view && st.pub.q && ['question', 'closed', 'answer', 'wrong'].includes(ph);
  const item = (tab, label) => `<button data-tab="${tab}" class="${st.tab === tab ? 'on' : ''}">${label}</button>`;
  return `${item('game', 'Spel')}${item('stand', 'Stand')}${item('teams', 'Teams en foto\'s')}${item('vragen', 'Vragen')}${item('links', 'Links en toestellen')}${item('eind', '🎬 Aftelvideo')}
    ${st.pub.meta?.started ? '<button class="menuback" data-act="restart">↺ Start spel opnieuw</button>' : ''}
    ${terug ? '<button data-act="back" class="menuback">↩ Eén stap terug</button>' : ''}
    ${!st.pub.meta?.started && teams().length && questions().length ? '<button data-act="forcestart" class="menuback">Noodstart zonder foto\'s</button>' : ''}
    <p class="hint">versie ${new URL(import.meta.url).searchParams.get('v') || 'onbekend'}</p>`;
}

// geef het scherm door welke YouTube-video's eraan komen, dan staan ze al geladen klaar
function klaarzetten() {
  if (!st.pub.meta?.started || !questions().length) return;
  const ph = st.pub.state?.phase || 'lobby', cur = st.sec.questions?.[st.pub.q?.id], next = nextQ(), lijst = [];
  if (cur && ph === 'question') lijst.push(musicCmd(cur, 'frag'), musicCmd(cur, 'na'));
  else { if (cur && ['closed', 'answer', 'wrong'].includes(ph)) lijst.push(musicCmd(cur, 'na')); if (next && next.id !== cur?.id || next && !['closed'].includes(ph)) lijst.push(musicCmd(next, 'frag')); }
  const wil = [...new Set(lijst.filter(m => m?.cmd === 'video').map(m => `${m.id}|${m.start || 0}`))].join(' ');
  if (wil !== (st.pub.klaar || '')) store.set(`${P}/klaar`, wil || null);
}
let pending = false;
function render() {
  klaarzetten();
  setHtml($('#balk'), balkHtml());
  const a = document.activeElement;
  if (a && app.contains(a) && a.matches('input:not([type=file]):not([type=checkbox])')) { pending = true; vulBinnen(); return; }
  pending = false;
  $('#status').textContent = statusText();
  setHtml($('#menu'), menuHtml()); $('#menu').hidden = !st.menu;
  const y = scrollY;
  setHtml(app, pageHtml()); vulBinnen();
  scrollTo(0, y);
}
app.addEventListener('focusout', () => setTimeout(() => pending && render(), 50));

/* ---------- acties ---------- */
const setPhase = (phase, extra = {}) => store.update(P, { state: { phase, n: Date.now() }, ...extra });
const puntenNu = extra => calcScores(Object.keys(st.sec.done || {}), st.pub.ronde || 0, extra);
const stopMusic = () => ({ cmd: 'stop', n: Date.now() });
// wat het scherm en de teams van een vraag te zien krijgen
const screenQ = q => ({ id: q.id, round: q.round, nr: q.nr, type: q.type, text: q.text, textB: q.textB || '', points: q.points, pointsB: q.pointsB, music: !!(q.music || q.video), photo: q.photo || null, photoFile: q.photoFile || null, pre: [!q.video && q.music, q.aMusic].filter(Boolean).map(x => hash(String(x).toLowerCase())), hide: !q.show, inRound: questions().filter(x => x.round === q.round).length });
function revealOf(q) {
  const results = {};
  for (const t of teams()) { const a = answerOf(q.id, t.id); results[t.id] = { a: a.a || '', b: a.b || '', okA: !!verdict(q, t.id, 'a'), okB: !!(q.textB && verdict(q, t.id, 'b')), pts: pointsFor(q, t.id) }; }
  return { qid: q.id, answer: firstAnswer(q.answer), answerB: q.textB ? firstAnswer(q.answerB) : '', results };
}

const acts = {
  edit(d) { if (!d.q) return; st.edit = d.q; document.activeElement?.blur(); pending = false; render(); scrollTo(0, 0); },
  editoff() { st.edit = null; render(); },
  async newq(d) {
    const qs = questions(), round = +d?.r || qs.at(-1)?.round || 1, id = 'q' + rid(6);
    await store.set(`${S}/questions/${id}`, { id, round, nr: qs.filter(q => q.round === round).length + 1, type: 'open', text: 'Nieuwe vraag', answer: '', points: 1, textB: '', answerB: '', pointsB: 1, music: '', start: 0, loop: false, note: '' });
    st.edit = id; render(); scrollTo(0, 0);
  },
  async delq(d) {
    const q = st.sec.questions[d.q]; if (!q || vast(q)) return;
    if (!confirm(`Vraag ${q.round}.${q.nr} verwijderen?\n\n${q.text}`)) return;
    const all = questions(), i = all.findIndex(x => x.id === q.id);
    st.edit = (all[i + 1] || all[i - 1])?.id || null;
    await store.update(`${S}/questions`, { ...renum(q.round, q.id), [q.id]: null }); toast('Vraag verwijderd');
  },
  async moveq(d) {
    const q = st.sec.questions[d.q]; if (!q || vast(q)) return;
    const rq = questions().filter(x => x.round === q.round), i = rq.findIndex(x => x.id === q.id), b = rq[i + +d.d]; if (!b) return;
    if (vast(b)) return toast('Die plek is al gespeeld');
    await store.update(`${S}/questions`, { [`${q.id}/nr`]: b.nr, [`${b.id}/nr`]: q.nr });
  },
  async moveround(id, round) {
    const q = st.sec.questions[id]; if (!q || vast(q) || round === q.round) return;
    await store.update(`${S}/questions`, { ...renum(q.round, id), [`${id}/round`]: round, [`${id}/nr`]: questions().filter(x => x.round === round).length + 1 });
    toast(`Verplaatst naar ronde ${round}`);
  },
  delqphoto(d) { const up = { [`${S}/questions/${d.q}/photo`]: null, [`${S}/questions/${d.q}/photoFile`]: null }; if (st.pub.q?.id === d.q) { up[`${P}/q/photo`] = null; up[`${P}/q/photoFile`] = null; } store.update('', up); },
  test(d) { const q = st.sec.questions[d.q], m = q && musicCmd(q, d.na ? 'na' : 'frag'); if (m) { store.set(`${P}/music`, m); toast('Speelt op het scherm'); } else toast('Geen fragment ingesteld'); },
  export() { downloadExcel(questions(), 'paco-ciao-kwis-vragen.xlsx'); },
  meer() { const id = st.pub.q?.id; st.meer = st.meer === id ? null : id; render(); if (st.meer) $('.meerknop')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  async copy(d) { try { await navigator.clipboard.writeText(d.v); toast('Link gekopieerd'); } catch { prompt('Kopieer de link:', d.v); } },
  addteam() { const order = Math.max(0, ...teams().map(t => t.order || 0)) + 1; store.set(`${P}/teams/${rid(8)}`, { order, name: '', members: '' }); },
  delteam(d) { if (confirm('Dit team verwijderen?')) store.update(P, { [`teams/${d.tid}`]: null, [`photos/${d.tid}`]: null }); },
  delphoto(d) { store.update(P, { [`photos/${d.tid}/${d.pid}`]: null, [`photook/${d.tid}/${d.pid}`]: null }); },
  cdstart() { const m = parseFloat($('#cdmin')?.value) || 10; store.set(`${P}/countdown`, { end: Date.now() + m * 60000 }); },
  cdstop() { store.set(`${P}/countdown`, null); },
  okphoto(d) { store.set(`${P}/photook/${d.tid}/${d.pid}`, st.pub.photook?.[d.tid]?.[d.pid] ? null : true); },
  forcestart() { if (confirm('Toch starten? Teams zonder goedgekeurde foto krijgen de mascotte in beeld.')) acts.start(); },
  template() { downloadExcel(Object.values(rowsToQuestions(toRows(DEMO))), 'paco-ciao-kwis-sjabloon.xlsx'); },
  demo() { if (!questions().length || confirm('De huidige vragen vervangen door voorbeeldvragen?')) store.set(`${S}/questions`, rowsToQuestions(toRows(DEMO))); },
  karaoke(d) { if (d.on) { store.set(`${P}/music`, stopMusic()); store.set(`${P}/zwart`, false); } store.set(`${P}/karaoke`, d.on ? { on: true, zoom: st.pub.karaoke?.zoom || 1, x: st.pub.karaoke?.x || 0, y: st.pub.karaoke?.y || 0 } : { ...(st.pub.karaoke || {}), on: false }); },
  kzoom(d) { const z = Math.min(4, Math.max(1, Math.round(((st.pub.karaoke?.zoom || 1) + +d.d) * 10) / 10)); store.update(`${P}/karaoke`, { zoom: z }); },
  kschuif(d) { const k = st.pub.karaoke || {}, b = v => Math.max(-60, Math.min(60, v)); store.update(`${P}/karaoke`, { x: b((k.x || 0) + (+d.x || 0)), y: b((k.y || 0) + (+d.y || 0)) }); },
  beeld(d) {
    if (d.b === 'juke') { st.tab = 'juke'; st.menu = false; document.activeElement?.blur(); return render(); }
    if (jukeAan()) acts.jukestop();
    const k = st.pub.karaoke || {};
    if (d.b === 'karaoke') store.set(`${P}/music`, stopMusic());
    store.update(P, { zwart: d.b === 'zwart', karaoke: { ...k, on: d.b === 'karaoke', zoom: k.zoom || 1, x: k.x || 0, y: k.y || 0 } });
    st.tab = d.b === 'karaoke' ? 'karaoke' : 'game'; render();
  },
  puntteam(d) { st.puntTeam = d.tid; render(); },
  puntaantal(d) { st.puntAantal = +d.n; render(); },
  juryopen() { if (st.pub.state?.phase === 'question') return; st.puntTeam = ''; st.puntAantal = 1; st.tab = 'stand'; store.set(`${P}/jury`, { open: true, n: Date.now() }); render(); scrollTo(0, 0); },
  jurydicht() { store.set(`${P}/jury`, { open: false, n: Date.now() }); },
  // straf- of extra punten: telt meteen mee en geeft een effect op het scherm
  punten(d) {
    const tid = st.puntTeam; if (!st.pub.teams?.[tid] || st.pub.state?.phase === 'question') return;
    const n = Date.now(), pts = (d.soort === 'straf' ? -1 : 1) * (st.puntAantal || 1), nieuw = { tid, pts, t: n }, id = rid(8);
    st.puntTeam = ''; st.puntAantal = 1;
    store.update('', { [`${S}/extra/${id}`]: nieuw, [`${P}/scores`]: puntenNu({ ...st.sec.extra, [id]: nieuw }), [`${P}/effect`]: { soort: d.soort, tid, pts, n }, [`${P}/jury`]: { open: false, n } });
    toast(`${teamName(st.pub.teams[tid])}: ${plusMin(pts)}`);
  },
  puntweg(d) {
    const x = st.sec.extra?.[d.id]; if (!x || !confirm(`${plusMin(x.pts)} voor ${teamName(st.pub.teams?.[x.tid])} ongedaan maken?`)) return;
    const over = { ...st.sec.extra }; delete over[d.id];
    store.update('', { [`${S}/extra/${d.id}`]: null, [`${P}/scores`]: puntenNu(over) });
  },
  jukespeel(d) { const x = jukeLijst().find(x => x.key === d.k); if (x) kUit(), store.set(`${P}/juke`, { cmd: 'play', key: x.key, ...x.cmd, n: Date.now() }); },
  jukestop() { store.set(`${P}/juke`, { cmd: 'stop', n: Date.now() }); },
  jukeweg(d) { const j = st.sec.juke?.[d.k]; if (j && confirm(`"${j.titel}" uit de jukebox halen?`)) store.set(`${S}/juke/${d.k}`, null); },
  async jukeerbij() {
    const v = id => $(id).value.trim(), link = v('#jlink'), video = parseLink(link).video, start = secs(v('#jstart')) || 0, end = secs(v('#jeind')) || 0;
    let titel = v('#jtitel');
    if (!video) return toast('Dit is geen YouTube-link');
    if (end && end <= start) return toast('Het eind moet na de start liggen');
    document.activeElement?.blur();
    if (!titel) try { titel = (await (await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + video)}`)).json()).title; } catch {}
    await store.set(`${S}/juke/${rid(8)}`, { titel: titel || 'YouTube-clip', video, start, end, t: Date.now() });
    for (const id of ['#jlink', '#jtitel', '#jstart', '#jeind']) if ($(id)) $(id).value = '';
    toast('Clip toegevoegd');
  },
  eindkies(d) { store.update(`${P}/eind`, { file: d.f }); },
  eindaan() { const e = st.pub.eind || {}; if (e.on || e.start) store.update(`${P}/eind`, { on: !e.on, test: null }); },
  eindtest() { store.update(`${P}/eind`, { test: Date.now() + 10000 }); },
  eindteststop() { store.update(`${P}/eind`, { test: null }); },
  kreset() { store.update(`${P}/karaoke`, { zoom: 1, x: 0, y: 0 }); },
  kkleur() { store.update(`${P}/karaoke`, { kleur: !st.pub.karaoke?.kleur }); },
  kcontrast(d) { store.update(`${P}/karaoke`, { contrast: Math.min(8, Math.max(1, (st.pub.karaoke?.contrast || 3) + +d.d)) }); },
  async restart() {
    if (!confirm('Spel opnieuw starten? Alle antwoorden, punten, straf- en extra punten worden gewist. Teams, foto\'s, vragen en de jukebox blijven staan.')) return;
    for (const k of ['q', 'ronde', 'answers', 'reveal', 'scores', 'countdown', 'karaoke', 'effect', 'jury', 'juke']) await store.set(`${P}/${k}`, null);
    for (const k of ['judg', 'done', 'hold', 'extra']) await store.set(`${S}/${k}`, null);
    await store.set(`${P}/music`, stopMusic());
    await store.set(`${P}/state`, { phase: 'lobby', n: Date.now() });
    st.view = null; st.tab = 'game'; st.menu = false; toast('Het spel staat weer aan het begin');
  },
  async reset() { if (!confirm('Echt ALLES wissen: teams, foto\'s, vragen en scores?')) return; await store.set(P, null); await store.set(S, null); toast('Alles gewist'); },
  start() { store.update(P, { countdown: null, meta: { started: true }, state: { phase: 'lobby', n: Date.now() } }); },
  round(d) { const r = +d?.r || nextQ()?.round, q = questions().find(x => x.round === r && !st.sec.done?.[x.id]); if (q) store.update(P, { ronde: q.round, state: { phase: 'round', round: q.round, count: questions().filter(x => x.round === q.round).length, n: Date.now() }, music: stopMusic() }); },
  show(d, q = nextQ()) {
    if (!q) return;
    // alleen de vraag; muziek, video en foto komen pas met Start fragment
    store.update(P, { q: screenQ(q),
      reveal: null, music: stopMusic(), state: { phase: 'question', n: Date.now() } });
  },
  view() { const l = seenQs(), i = l.findIndex(q => q.id === st.pub.q?.id), nu = ['lobby', 'round'].includes(st.pub.state?.phase); st.view = (nu || i < 0 ? l[nu && i >= 0 ? i : l.length - 1] : l[i - 1] || l[i])?.id; render(); scrollTo(0, 0); },
  goto(d) { st.view = d.q; render(); },
  viewoff() { st.view = null; render(); },
  // eerdere vraag met antwoord terug op het scherm; "Verder met het spel" zet alles terug zoals het was
  async again(d) {
    const q = st.sec.questions[d.q]; if (!q || st.pub.state?.phase === 'question') return;
    if (!st.sec.hold) await store.set(`${S}/hold`, { q: st.pub.q || null, reveal: st.pub.reveal || null, state: st.pub.state || { phase: 'lobby' } });
    st.view = null;
    await store.update(P, { q: screenQ(q), reveal: revealOf(q), music: stopMusic(), state: { phase: 'answer', n: Date.now() } });
  },
  async resume() {
    const h = st.sec.hold; if (!h) return;
    await store.update(P, { q: h.q || null, reveal: h.reveal || null, music: stopMusic(), state: { ...h.state, n: Date.now() } });
    await store.set(`${S}/hold`, null);
  },
  async replay(d) {
    const q = st.sec.questions[d.q]; if (!q || st.pub.state?.phase === 'question') return;
    if (!confirm('Deze vraag opnieuw spelen? De teams kunnen weer typen en de punten van deze vraag worden teruggedraaid.')) return;
    const done = Object.keys(st.sec.done || {}).filter(id => id !== q.id);
    st.view = null;
    await store.update(S, { [`done/${q.id}`]: null, [`judg/${q.id}`]: null, hold: null });
    await store.update(P, { ronde: q.round, scores: calcScores(done, q.round), ...Object.fromEntries(Object.keys(st.pub.answers?.[q.id] || {}).map(t => [`answers/${q.id}/${t}/sent`, null])) });
    acts.show(null, q);
  },
  // tijdens de vraag het fragment; na STOP het fragment na de vraag (met het antwoord), dat doorloopt tot de volgende vraag
  play(d, frag) { kUit(); const q = st.sec.questions[st.pub.q.id], m = musicCmd(q, st.pub.state?.phase !== 'question' && !frag ? 'na' : 'frag'); if (m) store.set(`${P}/music`, m); else toast('Geen fragment ingesteld'); },
  fragment() { acts.play(null, true); },
  // alles wat bij de vraag hoort tegelijk op het scherm: muziek of video, en de foto
  fragaan() { kUit(); const q = st.sec.questions[st.pub.q.id]; store.update(P, { music: musicCmd(q, 'frag') || stopMusic(), 'q/fotoAan': q.photo || q.photoFile ? true : null }); },
  fraguit() { store.update(P, { music: stopMusic(), 'q/fotoAan': null }); },
  stopmusic() { store.set(`${P}/music`, stopMusic()); },
  stop() { setPhase('closed', { music: stopMusic() }); },
  async newlink(d) {
    if (!confirm('Nieuwe link maken? De oude link werkt dan direct niet meer en het gekoppelde toestel wordt losgemaakt.')) return;
    const code = rid(6);
    await store.update(P, { [`teams/${d.tid}/code`]: code, [`teams/${d.tid}/dev`]: null, [`blocked/${d.tid}`]: null });
    acts.copy({ v: teamLink(d.tid, code) });
  },
  async release(d) {
    if (!confirm('Toestel vrijgeven? Het eerstvolgende toestel dat de link opent speelt voor dit team.')) return;
    await store.update(P, { [`teams/${d.tid}/dev`]: null, [`blocked/${d.tid}`]: null }); toast('Toestel vrijgegeven');
  },
  async back() {
    const phase = st.pub.state?.phase, q = st.sec.questions?.[st.pub.q?.id]; if (!q) return;
    // de lopende vraag intrekken: terug naar het antwoord van de vorige vraag, of naar het begin van de ronde
    if (phase === 'question') {
      const getypt = Object.values(st.pub.answers?.[q.id] || {}).some(a => a.a || a.b);
      if (!confirm(`Terug naar vóór deze vraag?${getypt ? ' Wat de teams nu hebben ingetypt vervalt.' : ''} Je kunt hem daarna gewoon weer starten.`)) return;
      const vorige = seenQs().filter(x => x.id !== q.id).pop(), basis = { [`answers/${q.id}`]: null, music: stopMusic() };
      st.meer = null;
      return vorige?.round === q.round
        ? store.update(P, { ...basis, q: screenQ(vorige), reveal: revealOf(vorige), state: { phase: 'answer', n: Date.now() } })
        : store.update(P, { ...basis, q: null, reveal: null, ronde: q.round, state: { phase: 'round', round: q.round, count: questions().filter(x => x.round === q.round).length, n: Date.now() } });
    }
    if (phase === 'closed') {
      if (!confirm('De vraag heropenen? Teams kunnen weer typen. Wat al gekeurd is vervalt.')) return;
      await store.set(`${S}/judg/${q.id}`, null);
      return setPhase('question', { music: stopMusic(), 'q/fotoAan': null, ...Object.fromEntries(Object.keys(st.pub.answers?.[q.id] || {}).map(t => [`answers/${q.id}/${t}/sent`, null])) });
    }
    if (phase === 'answer') {
      if (!confirm('Terug naar keuren? Het antwoord verdwijnt van het scherm en de punten van deze vraag worden teruggedraaid.')) return;
      const done = Object.keys(st.sec.done || {}).filter(id => id !== q.id);
      await store.set(`${S}/done/${q.id}`, null);
      return store.update(P, { reveal: null, music: stopMusic(), scores: calcScores(done, q.round), state: { phase: 'closed', n: Date.now() } });
    }
    if (phase === 'wrong') return setPhase('answer');
  },
  async judge(d) {
    const qid = st.view || st.pub.q.id;
    await store.set(`${S}/judg/${qid}/${d.tid}/${d.p}`, d.v === '1');
    if (st.sec.done?.[qid]) await store.set(`${P}/scores`, calcScores(Object.keys(st.sec.done), st.pub.ronde || st.sec.questions[qid].round)); // achteraf verbeterd: stand klopt meteen
  },
  async reveal() {
    const q = st.sec.questions[st.pub.q.id]; if (!allJudged(q)) return;
    const up = {}; for (const t of teams()) for (const p of partsOf(q)) if (verdict(q, t.id, p) === undefined) up[`${t.id}/${p}`] = oordeel(q, t.id, p);
    if (Object.keys(up).length) await store.update(`${S}/judg/${q.id}`, up);
    const done = [...Object.keys(st.sec.done || {}), q.id];
    await store.set(`${S}/done/${q.id}`, Date.now());
    await store.update(P, { reveal: revealOf(q), scores: calcScores(done, q.round), state: { phase: 'answer', n: Date.now() } });
  },
  wrong() { setPhase('wrong'); },
  drum() { setPhase('drum', { music: stopMusic() }); },
  go(d) { setPhase(einde() && !d?.tussen ? 'final' : 'standings', { music: stopMusic() }); },
};

document.addEventListener('click', e => {
  const tab = e.target.closest('[data-tab]');
  if (e.target.closest('#burger')) { st.menu = !st.menu; return render(); }
  if (st.menu && !e.target.closest('#menu')) { st.menu = false; render(); }
  if (tab) { st.tab = tab.dataset.tab; st.menu = false; if (!params.get('demo')) localStorage.setItem('oliebol-tab', st.tab); document.activeElement?.blur(); pending = false; return render(); }
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) { if (b.closest('#menu')) { st.menu = false; st.tab = 'game'; render(); } acts[b.dataset.act]?.(b.dataset); }
});

app.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'eindstart') { const tijd = t.value ? new Date(t.value).getTime() : null; store.update(`${P}/eind`, tijd ? { start: tijd } : { start: null, on: false }); return; }
  if (t.dataset.e) {
    const id = t.dataset.id, f = t.dataset.e, q = st.sec.questions?.[id]; if (!q) return;
    const tijd = v => { const s = secs(v); return s == null || s < 0 ? null : s; };
    let up;
    if (f === 'round') return acts.moveround(id, +t.value);
    if (f === 'photo') { if (!t.files[0]) return; try { up = { photo: await toDataUrl(t.files[0]), photoFile: t.files[0].name }; } catch { return toast('Foto lukte niet'); } }
    else if (f === 'musicPick' || f === 'aMusicPick') {
      const naam = t.files[0]?.name; if (!naam) return;
      up = f === 'musicPick' ? { music: naam, video: null, spotify: null } : { aMusic: naam, aVideo: null };
      toast(`${naam} gekozen. Hij moet ook in de muziekmap staan.`);
    }
    else if (f === 'link') { const l = parseLink(t.value); if (t.value.trim() && !l.video && !l.spotify) toast('Dit is geen YouTube- of Spotify-link'); up = { video: l.video || null, spotify: l.spotify || null }; }
    else if (f === 'aLink') { const l = parseLink(t.value); if (t.value.trim() && !l.video) toast('Dit is geen YouTube-link'); up = { aVideo: l.video || null }; }
    else if (f === 'start') up = { start: tijd(t.value) || 0 };
    else if (f === 'end' || f === 'aStart' || f === 'aEnd') up = { [f]: tijd(t.value) };
    else if (f === 'points') up = { points: parseFloat(String(t.value).replace(',', '.')) || 0 };
    else if (f === 'beeld') up = { sound: !t.checked };
    else if (f === 'naBeeld') up = { aSound: !t.checked };
    else if (f === 'geluid') up = { mute: !t.checked };
    else if (f === 'show' || f === 'loop') up = { [f]: t.checked };
    else up = { [f]: t.value.trim() };
    const all = Object.fromEntries(Object.entries(up).map(([k, v]) => [`${S}/questions/${id}/${k}`, v]));
    // staat deze vraag nu op het scherm, dan gaat de wijziging daar meteen mee
    if (st.pub.q?.id === id) { const nu = screenQ({ ...q, ...up }); for (const k of ['text', 'points', 'hide', 'type', 'music', 'pre', 'photo', 'photoFile']) all[`${P}/q/${k}`] = nu[k] ?? null; }
    return store.update('', all);
  }
  if (t.dataset.field) return store.set(`${P}/teams/${t.dataset.tid}/${t.dataset.field}`, t.value.trim());
  if (t.dataset.pts) { const v = parseFloat(t.value) || 0, id = st.pub.q.id; return store.update('', { [`${S}/questions/${id}/${t.dataset.pts}`]: v, [`${P}/q/${t.dataset.pts}`]: v }); }
  if (t.dataset.photo && t.files[0]) { try { await store.set(`${P}/photos/${t.dataset.photo}/${rid(6)}`, await toDataUrl(t.files[0])); toast('Foto opgeslagen'); } catch { toast('Foto lukte niet'); } return; }
  if (t.dataset.toon) { const id = t.dataset.toon, up = { [`${S}/questions/${id}/show`]: t.checked }; if (st.pub.q?.id === id) up[`${P}/q/hide`] = !t.checked; return store.update('', up); }
  if (t.dataset.q === 'link') { const l = parseLink(t.value); return store.update(`${S}/questions/${st.pub.q.id}`, { video: l.video || null, spotify: l.spotify || null }); }
  if (t.dataset.q) { const v = t.type === 'checkbox' ? t.checked : (parseFloat(t.value) || 0); return store.set(`${S}/questions/${st.pub.q.id}/${t.dataset.q}`, v); }
  if ('upload' in t.dataset && t.files[0]) {
    try {
      let qs;
      if (/\.txt$/i.test(t.files[0].name)) qs = textToQuestions(await t.files[0].text());
      else { const wb = XLSX.read(await t.files[0].arrayBuffer()); qs = rowsToQuestions(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' })); }
      if (!Object.keys(qs).length) return toast('Geen vragen gevonden. Klopt de kolom "vraag"?');
      if (questions().length && !confirm(`De ${questions().length} vragen die er nu staan vervangen door de ${Object.keys(qs).length} uit dit bestand? Fragmenten, tijden en foto's die je in de app hebt ingesteld blijven staan als ze niet in het bestand staan.`)) { t.value = ''; return; }
      behoudApp(qs, questions()); await store.set(`${S}/questions`, qs); toast(`${Object.keys(qs).length} vragen geladen`);
    } catch (err) { console.error(err); toast('Bestand kon niet gelezen worden'); }
  }
});

store.on(P, v => { st.pub = v || {}; render(); });
store.on(S, v => { st.sec = v || {}; render(); });
