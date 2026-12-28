import { params, $, esc, rid, createStore, setHtml, pick, fmtPts, teamName, OLIEBOL, ROAST_WRONG, ROAST_EMPTY, PRAISE, TEAM_WAIT, MOODS, photoUrl } from './common.js';

const gid = params.get('g'), tid = params.get('t'), code = params.get('c') || '';
// elk toestel krijgt een eigen kenmerk: per team mag er maar één toestel meespelen
let dev = localStorage.getItem('paco-dev'); if (!dev) { dev = rid(10); localStorage.setItem('paco-dev', dev); }
let refused = false;
const linkOk = () => !!st.team && (st.team.code || '') === code;
const active = () => linkOk() && st.team.dev === dev;
const app = $('#app');
$('#logo').innerHTML = OLIEBOL;
const store = await createStore();
const P = `pub/${gid}`;
const st = { photos: {}, meta: null, team: undefined, q: null, state: null, reveal: null, scores: null, mine: {} };
let part = params.get('part') || 'a', editName = false;
let draft = { a: '', b: '' }, draftQ = null, unsubAns = null, timer = null;

const phase = () => st.state?.phase || 'lobby';
const sent = () => !!st.mine?.sent;
const save = extra => { if (!st.q || !active()) return; store.update(`${P}/answers/${st.q.id}/${tid}`, { a: draft.a.trim(), b: draft.b.trim(), ...extra }); };

function photosHtml() {
  const n = MOODS.filter(m => st.photos?.[m.key]).length;
  return `<section class="card"><h2>Teamfoto's <span class="count">${n}/3</span></h2>
    <div class="moods">${MOODS.map(m => `<label class="mood ${st.photos?.[m.key] ? 'done' : ''}">${st.photos?.[m.key] ? `<img src="${st.photos[m.key]}" alt="">` : '<span class="cam">📷</span>'}<b>${m.label}</b>${st.photos?.[m.key] ? `<small>${st.ok?.[m.key] ? '✓ goedgekeurd' : 'wacht op jury'}</small>` : ''}<input type="file" accept="image/*" capture="user" data-mood="${m.key}" hidden></label>`).join('')}</div></section>`;
}

function photoStep(m) {
  const i = MOODS.indexOf(m);
  return `<section class="card center"><p class="qmeta">Foto ${i + 1} van ${MOODS.length}</p><h2 class="moodname">${m.label}</h2>
    <label class="big go shot">📷 Foto<input type="file" accept="image/*" capture="user" data-mood="${m.key}" hidden></label></section>`;
}

// Eén boodschap per scherm, zo kort mogelijk.
const kaart = (inhoud, cls = '') => `<section class="card center ${cls}">${inhoud}</section>`;
function view() {
  if (!gid || !tid || st.team === null) return kaart('<h2>Link klopt niet</h2><p>Vraag de quizmaster.</p>');
  if (st.team === undefined) return kaart('<p>Laden…</p>');
  if (!linkOk()) return kaart('<h2>Link vervallen</h2><p>Vraag de quizmaster om de nieuwe link.</p>');
  if (st.team.dev && st.team.dev !== dev) return kaart('<h2>Ander toestel speelt al</h2><p>Vraag de quizmaster.</p>');
  if (!st.team.dev) return refused ? kaart('<button class="big go" data-act="claim">Speel op dit toestel</button>') : kaart('<p>Laden…</p>');
  const q = st.q, ph = phase(), bezig = ph === 'question' || ph === 'closed';
  // stap 1: teamnaam (alleen voor de start), stap 2: de drie foto's, daarna pas het spel
  if (!st.meta?.started && (!st.team.name || editName)) return kaart(`<h2>Teamnaam</h2>
      <input id="name" maxlength="28" value="${esc(st.team.name || '')}" autocomplete="off">
      <button class="big go" data-act="name">Opslaan</button>`);
  const todo = MOODS.find(m => !st.photos?.[m.key]);
  if (todo && !bezig) return photoStep(todo);
  if (!st.meta?.started) return kaart('<h2>Klaar!</h2><p>Wacht op de start.</p>');
  if (ph === 'round') return kaart(`<p class="pos">Ronde ${st.state.round}</p>`);
  if (ph === 'lobby' || !q) return kaart('<h2>Wacht op de vraag</h2>');
  const head = `<div class="qmeta">Vraag ${q.nr}${q.textB ? part.toUpperCase() : ''}</div>`;
  if (ph === 'question' && !sent()) {
    const mode = q.type === 'benadering' ? 'inputmode="decimal"' : '';
    if (q.textB && part === 'b') return `<section class="card">${head}<p class="qtext">${esc(q.textB)}</p>
      <input class="answer" id="b" autocomplete="off" autocapitalize="off">
      <button class="big go" data-act="send">Verstuur</button>
      <button class="ghost wide" data-act="prev">← Terug</button></section>`;
    return `<section class="card">${head}<p class="qtext">${esc(q.text)}</p>
      <input class="answer" id="a" ${mode} autocomplete="off" autocapitalize="off">
      <button class="big go" data-act="${q.textB ? 'next' : 'send'}">${q.textB ? 'Volgende →' : 'Verstuur'}</button></section>`;
  }
  const mine = `<p class="given">${esc(st.mine?.a) || '–'}${q.textB ? ' / ' + (esc(st.mine?.b) || '–') : ''}</p>`;
  if (ph === 'question') return kaart(`<h2>Verstuurd</h2>${mine}`);
  if (ph === 'closed') return kaart(`<h2 class="stoptxt">STOP</h2>${mine}`);
  const r = st.reveal?.results?.[tid];
  if ((ph === 'answer' || ph === 'wrong') && r) {
    const good = r.pts > 0, empty = !r.a && !r.b;
    return kaart(`<h2>${good ? '+' + fmtPts(r.pts) : 'Fout'}</h2>
      <p class="given">${esc(st.reveal.answer)}${st.reveal.answerB ? ' / ' + esc(st.reveal.answerB) : ''}</p>
      <p class="roast">${pick(good ? PRAISE : empty ? ROAST_EMPTY : ROAST_WRONG, q.id + tid)}</p>`, good ? 'win' : 'lose');
  }
  if (ph === 'standings' || ph === 'final') {
    const all = Object.entries(st.scores || {}).sort((a, b) => b[1].total - a[1].total);
    const pos = all.findIndex(([id]) => id === tid) + 1;
    return kaart(`<p class="pos">${pos || '?'}<small>e van ${all.length}</small></p>`);
  }
  return kaart('<h2>Kijk naar het scherm</h2>');
}

function render() {
  $('#tname').textContent = st.team ? teamName(st.team) : '';
  $('#score').textContent = st.meta?.started && st.scores?.[tid] ? fmtPts(st.scores[tid].total) + ' pt' : '';
  setHtml(app, view());
  for (const id of ['a', 'b']) { const el = $('#' + id); if (el && !el.value && draft[id]) el.value = draft[id]; }
}

app.addEventListener('input', e => {
  if (e.target.id !== 'a' && e.target.id !== 'b') return;
  draft[e.target.id] = e.target.value;
  clearTimeout(timer); timer = setTimeout(() => save(), 250);
});
app.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'name') $('[data-act=name]').click(); });
app.addEventListener('click', e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'claim') { refused = false; store.set(`${P}/teams/${tid}/dev`, dev); }
  if (act === 'name' && active()) { const v = $('#name').value.trim(); if (v) store.set(`${P}/teams/${tid}/name`, v); editName = false; render(); }
  if (act === 'editname') { editName = true; render(); }
  if (act === 'next' || act === 'prev') { part = act === 'next' ? 'b' : 'a'; render(); $('#' + part)?.focus(); }
  if (act === 'send') { clearTimeout(timer); save({ sent: true }); }
});

// hartslag: laat het grote scherm zien dat deze captain in de app zit
const pulse = () => { if (gid && tid && active()) store.set(`${P}/alive/${tid}`, document.visibilityState === 'visible' ? Date.now() : 0); };
setInterval(pulse, 5000); setTimeout(pulse, 1200);
document.addEventListener('visibilitychange', pulse);
addEventListener('pagehide', () => { if (gid && tid && active()) store.set(`${P}/alive/${tid}`, 0); });

store.on(`${P}/meta`, v => { st.meta = v; render(); });
store.on(`${P}/teams/${tid}`, v => {
  st.team = v;
  if (v && linkOk()) {
    if (v.dev === dev) refused = false;
    else if (!v.dev && !refused) store.set(`${P}/teams/${tid}/dev`, dev);
    else if (v.dev && !refused) { refused = true; store.set(`${P}/blocked/${tid}`, Date.now()); }
  }
  render();
});
store.on(`${P}/reveal`, v => { st.reveal = v; render(); });
store.on(`${P}/scores`, v => { st.scores = v; render(); });
store.on(`${P}/q`, v => {
  st.q = v;
  if (v?.id !== draftQ) {
    draftQ = v?.id; part = params.get('part') || 'a'; draft = { a: '', b: '' }; st.mine = {};
    unsubAns?.();
    unsubAns = v ? store.on(`${P}/answers/${v.id}/${tid}`, m => { st.mine = m || {}; if (m && !draft.a && !draft.b) draft = { a: m.a || '', b: m.b || '' }; render(); }) : null;
  }
  render();
});
store.on(`${P}/state`, v => {
  // bij STOP: wat er nu staat is het antwoord
  if (v?.phase === 'closed' && phase() === 'question' && !sent() && active()) { clearTimeout(timer); save(); st.mine = { ...st.mine, a: draft.a.trim(), b: draft.b.trim() }; }
  st.state = v; render();
});

// de captain maakt zelf de drie teamfoto's
store.on(`${P}/photos/${tid}`, v => { st.photos = v || {}; render(); });
app.addEventListener('change', async e => {
  const mood = e.target.dataset?.mood, file = e.target.files?.[0];
  if (!mood || !file || !active()) return;
  const lab = e.target.closest('label'); lab?.classList.add('busy');
  try { await store.update(P, { [`photos/${tid}/${mood}`]: await photoUrl(file), [`photook/${tid}/${mood}`]: null }); }
  catch { lab?.classList.remove('busy'); alert('De foto lukte niet. Probeer het nog een keer.'); }
});
store.on(`${P}/photook/${tid}`, v => { st.ok = v || {}; render(); });
