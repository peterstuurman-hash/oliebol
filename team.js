import { params, $, esc, createStore, setHtml, pick, fmtPts, teamName, OLIEBOL, ROAST_WRONG, ROAST_EMPTY, PRAISE, TEAM_WAIT } from './common.js';

const gid = params.get('g'), tid = params.get('t');
const app = $('#app');
$('#logo').innerHTML = OLIEBOL;
const store = await createStore();
const P = `pub/${gid}`;
const st = { meta: null, team: undefined, q: null, state: null, reveal: null, scores: null, mine: {} };
let draft = { a: '', b: '' }, draftQ = null, unsubAns = null, timer = null;

const phase = () => st.state?.phase || 'lobby';
const sent = () => !!st.mine?.sent;
const save = extra => { if (!st.q) return; store.update(`${P}/answers/${st.q.id}/${tid}`, { a: draft.a.trim(), b: draft.b.trim(), ...extra }); };

function view() {
  if (!gid || !tid || st.team === null) return `<section class="card center"><h2>Deze link klopt niet</h2><p>Vraag de quizmaster om een nieuwe link.</p></section>`;
  if (st.team === undefined) return `<section class="card center"><p>Even laden…</p></section>`;
  const q = st.q, ph = phase();
  if (!st.meta?.started) return `<section class="card center">
      <h2>Welkom, ${esc(st.team.captain || 'captain')}!</h2>
      <p>Jij bent de teamcaptain. ${st.team.members ? 'Jouw team: <b>' + esc(st.team.members) + '</b>' : 'De quizmaster deelt de teams in.'}</p>
      <label class="field">Kies een teamnaam<input id="name" maxlength="28" value="${esc(st.team.name || '')}" placeholder="Bijv. De Vuurpijlen"></label>
      <button class="big go" data-act="name">Opslaan</button>
      <p class="hint">Je kunt de naam wijzigen tot het spel start. Kies wijs: hij komt groot in beeld.</p></section>`;
  if (ph === 'round') return `<section class="card center"><p class="qmeta">Daar gaan we</p><p class="pos">Ronde ${st.state.round}</p><p>${st.state.count} vragen. Telefoon in de aanslag.</p></section>`;
  if (ph === 'lobby' || !q) return `<section class="card center"><h2>Het spel is begonnen</h2><p>Wacht op de eerste vraag. ${pick(TEAM_WAIT, tid)}</p></section>`;
  const head = `<div class="qmeta">Ronde ${q.round} · vraag ${q.nr} van ${q.inRound}</div>`;
  if (ph === 'question' && !sent()) {
    const mode = q.type === 'benadering' ? 'inputmode="decimal"' : '';
    return `<section class="card">${head}<p class="qtext">${esc(q.text)}</p>
      <input class="answer" id="a" ${mode} autocomplete="off" autocapitalize="off" placeholder="Jullie antwoord">
      ${q.textB ? `<p class="qtext sub">B. ${esc(q.textB)}</p><input class="answer" id="b" autocomplete="off" autocapitalize="off" placeholder="Antwoord B">` : ''}
      <button class="big go" data-act="send">Verstuur</button>
      <p class="hint">Bij STOP telt wat hier op dat moment staat.</p></section>`;
  }
  const mine = `<p class="given">${esc(st.mine?.a) || '<i>niets ingevuld</i>'}${q.textB ? ' / ' + (esc(st.mine?.b) || '<i>niets</i>') : ''}</p>`;
  if (ph === 'question') return `<section class="card center">${head}<h2>Verstuurd!</h2>${mine}<p>Nu maar hopen. ${pick(TEAM_WAIT, q.id)}</p></section>`;
  if (ph === 'closed') return `<section class="card center">${head}<h2 class="stoptxt">STOP</h2><p>Jullie antwoord:</p>${mine}<p class="hint">De jury kijkt na. Omkopen heeft geen zin. Bijna geen zin.</p></section>`;
  const r = st.reveal?.results?.[tid];
  if ((ph === 'answer' || ph === 'wrong') && r) {
    const good = r.pts > 0, empty = !r.a && !r.b;
    return `<section class="card center ${good ? 'win' : 'lose'}">${head}
      <h2>${good ? '+' + fmtPts(r.pts) + ' punt' + (r.pts === 1 ? '' : 'en') : 'Fout'}</h2>
      <p>Het goede antwoord: <b>${esc(st.reveal.answer)}</b>${st.reveal.answerB ? ' / <b>' + esc(st.reveal.answerB) + '</b>' : ''}</p>
      <p>Jullie zeiden:</p>${mine}
      <p class="roast">${pick(good ? PRAISE : empty ? ROAST_EMPTY : ROAST_WRONG, q.id + tid)}</p></section>`;
  }
  if (ph === 'drum') return `<section class="card center"><h2>🥁 Tromgeroffel…</h2><p>Kijk naar het grote scherm.</p></section>`;
  if (ph === 'standings' || ph === 'final') {
    const all = Object.entries(st.scores || {}).sort((a, b) => b[1].total - a[1].total);
    const pos = all.findIndex(([id]) => id === tid) + 1;
    return `<section class="card center"><h2>${ph === 'final' ? 'Eindstand' : 'Tussenstand'}</h2><p class="pos">${pos || '?'}<small>e van ${all.length}</small></p>
      <p>${pos === 1 ? 'Bovenaan. Geniet ervan zolang het duurt.' : pos === all.length ? 'Onderaan. Het kan alleen maar beter.' : 'Nog niks verloren. Nog niks gewonnen.'}</p></section>`;
  }
  return `<section class="card center"><p>Kijk naar het grote scherm.</p></section>`;
}

function render() {
  $('#tname').textContent = st.team ? teamName(st.team) : 'teamcaptain';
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
  if (act === 'name') { const v = $('#name').value.trim(); if (v) store.set(`${P}/teams/${tid}/name`, v); e.target.textContent = 'Opgeslagen ✓'; }
  if (act === 'send') { clearTimeout(timer); save({ sent: true }); }
});

// hartslag: laat het grote scherm zien dat deze captain in de app zit
const pulse = () => { if (gid && tid && st.team) store.set(`${P}/alive/${tid}`, document.visibilityState === 'visible' ? Date.now() : 0); };
setInterval(pulse, 5000); setTimeout(pulse, 1200);
document.addEventListener('visibilitychange', pulse);
addEventListener('pagehide', () => { if (gid && tid && st.team) store.set(`${P}/alive/${tid}`, 0); });

store.on(`${P}/meta`, v => { st.meta = v; render(); });
store.on(`${P}/teams/${tid}`, v => { st.team = v; render(); });
store.on(`${P}/reveal`, v => { st.reveal = v; render(); });
store.on(`${P}/scores`, v => { st.scores = v; render(); });
store.on(`${P}/q`, v => {
  st.q = v;
  if (v?.id !== draftQ) {
    draftQ = v?.id; draft = { a: '', b: '' }; st.mine = {};
    unsubAns?.();
    unsubAns = v ? store.on(`${P}/answers/${v.id}/${tid}`, m => { st.mine = m || {}; if (m && !draft.a && !draft.b) draft = { a: m.a || '', b: m.b || '' }; render(); }) : null;
  }
  render();
});
store.on(`${P}/state`, v => {
  // bij STOP: wat er nu staat is het antwoord
  if (v?.phase === 'closed' && phase() === 'question' && !sent()) { clearTimeout(timer); save(); st.mine = { ...st.mine, a: draft.a.trim(), b: draft.b.trim() }; }
  st.state = v; render();
});
