import { params, $, esc, createStore, setHtml, pick, hash, fmtPts, sortTeams, teamName, ranking, OLIEBOL, ROAST_WRONG, ROAST_EMPTY, PRAISE, LAST_PLACE, NOBODY, SERIOUS } from './common.js';

// zonder ?g= pakt het scherm het spel van de supervisor in dezelfde browser
const gid = params.get('g') || JSON.parse(localStorage.getItem('oliebol-sup') || 'null')?.gid;
const stage = $('#stage'), strip = $('#strip'), player = $('#player');
$('#glogo').innerHTML = OLIEBOL;
const store = await createStore();
let pub = {};
const getoond = new Set(); // teams waarvan de kaart al in de lobby staat
if (params.get('sb')) $('#gate').hidden = true; // storyboard: geen startscherm
if (params.get('stijl') !== 'bordeaux') document.body.classList.add('zw'); // zwart-wit is de standaard; &stijl=bordeaux geeft de oude stijl

/* ---------- geluid ---------- */
let ac, drumTimer;
const ctx = () => ac ??= new AudioContext();
function noise(t, dur, gain, type, freq) {
  const c = ctx(), buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = buf; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(c.destination); src.start(t);
}
function startDrum() {
  stopDrum(); const c = ctx(); let t = c.currentTime + 0.05;
  drumTimer = setInterval(() => { while (t < c.currentTime + 0.3) { noise(t, 0.09, 0.25 + Math.random() * 0.25, 'bandpass', 220); t += 0.045 + Math.random() * 0.012; } }, 100);
}
function stopDrum() { clearInterval(drumTimer); drumTimer = null; }
const crash = () => { const t = ctx().currentTime; noise(t, 1.8, 0.6, 'highpass', 3500); noise(t, 0.3, 0.9, 'lowpass', 120); };
// tussenstand: bij elke naam die in beeld valt een klap met een oplopende toon, de nummer 1 krijgt een bekkenslag
function toon(t, freq, dur = 0.35, gain = 0.3) { const c = ctx(), o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(freq, t); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur); }
let rankTimers = [], rankKlaar = Infinity;
// tijdplan in seconden: iedereen op een rij, dan een stilte met tromgeroffel, dan de nummer 1
const rankPlan = (n, final) => { const stap = final ? 2 : 1.2, top = n < 2 ? 1.2 : (n - 2) * stap + (final ? 4.2 : 3); return { top, op: i => i === 0 ? top : (n - 1 - i) * stap }; };
const RAAK = 0.42; // zo lang na de start van de zoef slaat de nummer 1 in
let mixer;
const uit = () => { if (!mixer) { mixer = ctx().createDynamicsCompressor(); mixer.connect(ctx().destination); } return mixer; };
// de zoef: ruis die van laag naar hoog en van links naar rechts over het scherm trekt, op zijn hardst bij de inslag
function zoefGeluid(t, aanloop, na) {
  const c = ctx(), dur = aanloop + na, buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
  src.buffer = buf; f.type = 'bandpass'; f.Q.value = 1.1;
  f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(5200, t + aanloop); f.frequency.exponentialRampToValueAtTime(260, t + dur);
  g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(1.8, t + aanloop); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  p.pan.setValueAtTime(-1, t); p.pan.linearRampToValueAtTime(-0.5, t + aanloop * 0.7); p.pan.linearRampToValueAtTime(0.9, t + dur);
  src.connect(f).connect(g).connect(p).connect(uit()); src.start(t);
}
// diepe dreun die wegzakt
function dreun(t, gain, dur) { const c = ctx(), o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(34, t + dur * 0.7); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(uit()); o.start(t); o.stop(t + dur); }
const schud = (kracht, ms) => $('.standings')?.animate([0, 1, -0.9, 0.7, -0.5, 0.3, 0].map((x, i) => ({ transform: `translate(${x * kracht}vw, ${(i % 2 ? 1 : -1) * Math.abs(x) * kracht * 0.7}vh)` })), { duration: ms });
function stopStand() { rankTimers.forEach(clearTimeout); rankTimers = []; const z = $('#zoef'); if (z) z.innerHTML = ''; }
function rankSound(final) {
  stopStand();
  const n = ranking(pub.teams, pub.scores).length, plan = rankPlan(n, final), ladder = [262, 294, 330, 392, 440, 523];
  rankKlaar = Date.now() + (plan.top + 2.5) * 1000;
  const na = (s, fn) => rankTimers.push(setTimeout(fn, s * 1000));
  if (!n) return;
  for (let i = n - 1; i > 0; i--) na(plan.op(i) + 0.2, () => { const t = ctx().currentTime, k = n - 1 - i;
    noise(t, 0.2, 0.9, 'lowpass', 140); dreun(t, 0.7, 0.45); toon(t, ladder[Math.max(0, ladder.length - n + k)], 0.35); schud(0.5 + k * 0.15, 260); });
  const lijnen = Array.from({ length: 22 }, (_, i) => `<i style="top:${(i * 41) % 100}%;--d:${(i * 0.055).toFixed(2)}s;--w:${30 + (i * 17) % 50}vw"></i>`).join('');
  const snippers = Array.from({ length: final ? 160 : 90 }, (_, i) => `<i style="left:${(i * 37) % 100}%;--d:${(i % 17) * 0.11}s;--v:${2.4 + (i % 5) * 0.45}s;--k:${['#ffc83d', '#fff', '#e0a020', '#fff3c4', '#ffdf80'][i % 5]}"></i>`).join('');
  na(Math.max(0, plan.top - 1.7), () => { const t = ctx().currentTime; for (let x = 0; x < 1.3; x += 0.05) noise(t + x, 0.08, 0.12 + x * 0.35, 'bandpass', 220); });
  na(plan.top - 1.2, () => { $('#zoef').innerHTML = `<div class="zdonker"></div><div class="zlijnen">${lijnen}</div>`; });
  na(Math.max(0, plan.top - 0.9), () => zoefGeluid(ctx().currentTime, 0.9 + RAAK, 1.1));
  na(plan.top, () => { const b = $('.standings li.first')?.getBoundingClientRect(); $('#zoef').style.setProperty('--y', `${b ? $('.standings ol').getBoundingClientRect().top + b.height / 2 : innerHeight / 3}px`); $('#zoef').insertAdjacentHTML('beforeend', '<div class="zkomeet"></div>'); });
  na(plan.top + RAAK, () => {
    const t = ctx().currentTime; crash(); dreun(t, 1.6, 1.6); noise(t, 0.5, 1, 'lowpass', 110);
    [523, 659, 784, 1047].forEach((f, i) => toon(t + 0.1 + i * 0.11, f, 1.3, 0.24));
    schud(2.6, 700);
    $('#zoef').innerHTML = `<div class="zflits"></div><div class="zring"></div><div class="zring twee"></div><div class="snippers">${snippers}</div>`;
  });
  if (final) [1.1, 2, 3.1].forEach(x => na(plan.top + RAAK + x, () => { const t = ctx().currentTime; dreun(t, 0.9, 0.7); noise(t, 1.2, 0.3, 'highpass', 3000); }));
  na(plan.top + 9, () => { $('#zoef').innerHTML = ''; });
}

/* ---------- muziek ---------- */
const local = new Map(), opHash = new Map(); const videos = new Map(), ondertitels = new Map(); // ondertitels: 'naam van de video zonder .mp4' -> [{ van, tot, tekst }]
let clip = null, lastPre = '';
const kaal = n => n.toLowerCase().replace(/\.\w+$/, '');
const srtTijd = t => { const [u, m, s] = t.trim().replace(',', '.').split(':'); return +u * 3600 + +m * 60 + +s; };
const leesSrt = t => t.replace(/\r/g, '').split(/\n\s*\n/).map(b => { const l = b.trim().split('\n'), i = l.findIndex(x => x.includes('-->')); if (i < 0) return null; const [van, tot] = l[i].split('-->').map(srtTijd); return { van, tot, tekst: l.slice(i + 1).join(' ').trim() }; }).filter(x => x && x.tot > x.van && x.tekst);
function laadMap(files, map) {
  let fotos = 0;
  local.clear(); opHash.clear(); videos.clear(); ondertitels.clear();
  for (const f of files) { if (/\.(mp3|m4a|wav|ogg)$/i.test(f.name)) { const u = URL.createObjectURL(f); local.set(f.name.toLowerCase(), u); opHash.set(hash(f.name.toLowerCase()), u); } else if (/\.(jpe?g|png|webp|gif)$/i.test(f.name)) { local.set(f.name.toLowerCase(), URL.createObjectURL(f)); fotos++; } else if (/\.(mp4|webm|mov|m4v)$/i.test(f.name)) videos.set(f.name, URL.createObjectURL(f)); else if (/\.srt$/i.test(f.name)) f.text().then(t => ondertitels.set(kaal(f.name), leesSrt(t))).catch(() => {}); }
  const muziek = local.size - fotos;
  $('#folderinfo').textContent = local.size || videos.size ? `Gekozen map: ${map || '(onbekend)'} · ${muziek} muziekbestanden${fotos ? ` · ${fotos} foto's` : ''}${videos.size ? ` · ${videos.size} video${videos.size > 1 ? "'s" : ''}` : ''}` : `In de map ${map || ''} staan geen muziekbestanden. Kies een andere map.`;
  meldVideos();
}
$('#folder').addEventListener('change', e => laadMap(e.target.files, (e.target.files[0]?.webkitRelativePath || '').split('/')[0]));
// De gekozen map onthouden (Chrome en Edge): na verversen komt hij vanzelf terug, hooguit na één keer toestaan
const mapDb = (mode, doe) => new Promise((ok, fout) => { const r = indexedDB.open('oliebol-map', 1); r.onupgradeneeded = () => r.result.createObjectStore('map'); r.onerror = () => fout(r.error);
  r.onsuccess = () => { const db = r.result, t = db.transaction('map', mode), q = doe(t.objectStore('map')); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = () => { db.close(); fout(t.error); }; }; });
async function mapBestanden(h, uit = []) { for await (const x of h.values()) { if (x.kind === 'directory') await mapBestanden(x, uit); else try { uit.push(await x.getFile()); } catch {} } return uit; }
const opent = naam => { $('#folderinfo').textContent = `De map ${naam} wordt geopend…`; };
$('#folder').closest('label').addEventListener('click', async e => {
  if (!window.showDirectoryPicker) return; // andere browsers: het gewone keuzevenster
  e.preventDefault();
  let h; try { h = await window.showDirectoryPicker({ id: 'kwis' }); } catch (x) { if (x.name !== 'AbortError') $('#folderinfo').textContent = 'De map openen lukte niet. Probeer het nog eens.'; return; }
  opent(h.name); wachtMap = null; startTekst();
  laadMap(await mapBestanden(h), h.name);
  mapDb('readwrite', s => s.put(h, 'map')).catch(() => {});
});
let wachtMap = null; // onthouden map waarvoor de browser nog één keer toestemming vraagt
function startTekst() { const b = $('#startbtn'); if (b) b.textContent = wachtMap ? `Open de map ${wachtMap.name}` : 'Start het scherm'; }
async function vorigeMap() {
  try {
    const h = await mapDb('readonly', s => s.get('map')); if (!h || local.size || videos.size) return;
    if (await h.queryPermission({ mode: 'read' }) === 'granted') { opent(h.name); laadMap(await mapBestanden(h), h.name); return; }
    wachtMap = h; startTekst(); $('#folderinfo').textContent = 'De browser vraagt of dit scherm de map weer mag lezen. Kies dan "Bij elk bezoek toestaan".';
  } catch { $('#folderinfo').textContent = 'De vorige map is niet gevonden. Kies de map opnieuw.'; }
}
async function openWacht() {
  const h = wachtMap; wachtMap = null;
  try {
    if (await h.requestPermission({ mode: 'read' }) === 'granted') { opent(h.name); laadMap(await mapBestanden(h), h.name); }
    else $('#folderinfo').textContent = 'Geen toestemming voor de map. Kies de map opnieuw, of start zonder map.';
  } catch { $('#folderinfo').textContent = 'De vorige map is niet gevonden. Kies de map opnieuw.'; }
  startTekst();
}
// YouTube-fragment: speelt van start tot eind, zonder titel of bediening in beeld.
// De supervisor geeft door welke video's eraan komen (pub.klaar: 'id|start'); die spelers staan dan al geladen klaar.
let yt = null, ytTick = null, ytApi = null, ytBeurt = 0, ytWil = [];
const spelers = new Map(); // 'id|start' -> speler
const ytSleutel = m => `${m.id}|${m.start || 0}`;
function maakSpeler(key) {
  if (spelers.has(key)) return spelers.get(key);
  const [id, start] = key.split('|'), s = { key, id, start: +start || 0, el: document.createElement('div'), p: null, ready: false, begonnen: false, fout: '', m: null };
  s.el.className = 'ytvak'; s.el.innerHTML = '<div></div>'; $('#video').append(s.el); spelers.set(key, s);
  loadYt().then(YT => {
    if (spelers.get(key) !== s) return;
    s.p = new YT.Player(s.el.firstChild, { videoId: id, width: '100%', height: '100%',
      playerVars: { autoplay: 0, controls: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, disablekb: 1, fs: 0, playsinline: 1, start: Math.floor(s.start) },
      events: { onReady: () => { s.ready = true; if (yt === s) speelNu(s); },
        onError: e => { const c = e.data; s.fout = c === 101 || c === 150 ? 'Deze YouTube-video mag niet buiten YouTube worden afgespeeld. Kies een andere link of gebruik een mp3.' : c === 100 ? 'Deze YouTube-video bestaat niet meer of is privé.' : c === 2 ? 'De YouTube-link klopt niet.' : `YouTube kan deze video niet afspelen (code ${c}).`; if (yt === s) { const f = s.fout; stopVideo(); melding(f); } },
        onStateChange: e => { s.el.dataset.staat = e.data; if (yt !== s) { if (e.data === 1) s.p.pauseVideo(); return; } if (e.data === 1) s.begonnen = true; if (e.data === 0) { if (s.m.loop) { s.p.seekTo(s.start, true); s.p.playVideo(); } else stopVideo(); } } } });
  });
  return s;
}
const speelNu = s => { if (s.m.mute) s.p.mute(); else s.p.unMute(); s.p.playVideo(); }; // niet spoelen: het begin staat al goed, en spoelen tijdens een reclame laat hem hangen
function weg(s) { spelers.delete(s.key); try { s.p?.destroy(); } catch {} s.el.remove(); }
function zetKlaar() { for (const key of ytWil) maakSpeler(key); for (const s of [...spelers.values()]) if (s !== yt && !ytWil.includes(s.key)) weg(s); }
function stopVideo() {
  ytBeurt++; clearInterval(ytTick); ytTick = null; const s = yt; yt = null; $('#video').classList.add('uit'); if (!s) return;
  s.el.classList.remove('aan');
  // meteen weer klaarzetten bij het begin, zodat Opnieuw ook direct start
  if (ytWil.includes(s.key) && s.ready && !s.fout) { s.begonnen = false; try { s.p.cueVideoById({ videoId: s.id, startSeconds: s.start }); } catch { weg(s); } } else weg(s);
  zetKlaar();
}
function loadYt() { return ytApi ||= new Promise(res => { window.onYouTubeIframeAPIReady = () => res(window.YT); const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { ytApi = null; s.remove(); melding('YouTube laadt niet. Controleer het internet en druk nog eens op Start fragment.'); }; document.head.append(s); }); }
let vorigePh = null;
function video(m) {
  $('#video').classList.remove('achter');
  if (yt && yt.key === ytSleutel(m)) { yt.m = m; if (yt.begonnen) { yt.p.seekTo(yt.start, true); speelNu(yt); } return; } // Opnieuw terwijl hij loopt
  stopVideo();
  const s = yt = maakSpeler(ytSleutel(m)), beurt = ytBeurt, end = m.end > s.start ? m.end : 0; s.m = m;
  if (s.fout) { const f = s.fout; stopVideo(); return melding(f); }
  $('#video').classList.remove('uit'); $('#video').classList.toggle('geluid', !!m.sound); s.el.classList.add('aan');
  if (s.ready) speelNu(s);
  ytTick = setInterval(() => { if (beurt !== ytBeurt || !end || !s.begonnen || !s.p?.getCurrentTime) return; if (s.p.getCurrentTime() >= end) { if (s.m.loop) s.p.seekTo(s.start, true); else stopVideo(); } }, 200);
  for (const ms of [3000, 7000, 12000]) setTimeout(() => { if (beurt === ytBeurt && !s.begonnen) s.p?.playVideo?.(); }, ms); // blijft hij stilstaan, dan nog een zetje
  setTimeout(() => { if (beurt === ytBeurt && !s.begonnen) melding('YouTube start niet. Controleer het internet op de schermlaptop en druk nog eens op Start fragment.'); }, 25000);
}
function music(m) {
  if (m && m.cmd !== 'stop') stopShow();
  if (m?.cmd !== 'video') stopVideo(); melding(''); player.onloadedmetadata = null; // een oude startopdracht mag nooit het volgende nummer starten
  if (m?.cmd === 'video') { player.pause(); clip = null; return video(m); }
  if (!m || m.cmd !== 'play') { melding(''); player.pause(); clip = null; return; }
  clip = m;
  melding('');
  const url = local.get(String(m.file).toLowerCase()) || 'audio/' + encodeURIComponent(m.file);
  const go = () => { player.onloadedmetadata = null; if (clip !== m) return; player.currentTime = m.start || 0; player.play().catch(() => melding("De browser blokkeert het geluid. Klik één keer op dit scherm en druk nog eens op Start fragment.")); };
  // staat het bestand al klaar (vooraf geladen of net gespeeld), dan start het meteen
  if (player.src === url && player.readyState >= 1) go(); else { player.onloadedmetadata = go; player.src = url; }
}
const melding = t => { if ($('#melding').textContent === t) return; $('#melding').textContent = t; $('#melding').hidden = !t; if (gid) store.set(`pub/${gid}/meldscherm`, t || null); }; // de supervisor ziet hem ook
const mistTekst = f => local.has(String(f).toLowerCase()) ? `${f} kan niet worden afgespeeld.` : local.size ? `${f} staat niet in de gekozen map.` : `Op de schermlaptop is geen map gekozen. Ververs het grote scherm en kies de map met muziek en foto's. Gezocht: ${f}`;
player.addEventListener('error', () => { if (clip) melding(mistTekst(clip.file)); });
if (!gid) { $('#startbtn').disabled = true; $('#folderinfo').textContent = 'Dit scherm hoort nog bij geen spel. Open het via de supervisor: ☰, Links en toestellen, Groot scherm.'; }
const restart = () => { if (!clip) return; if (clip.loop) { player.currentTime = clip.start || 0; player.play().catch(() => {}); } else { player.pause(); clip = null; } };
player.addEventListener('timeupdate', () => { if (clip?.end && player.currentTime >= clip.end) restart(); });
player.addEventListener('ended', restart);

loadYt(); // alvast klaarzetten, dan hapert de eerste YouTube-vraag niet
if (gid) vorigeMap();
$('#startbtn').addEventListener('click', () => { if (wachtMap) { openWacht(); return; } if (!videos.size) meldVideos(); ctx().resume(); $('#gate').remove(); if (!params.get('venster')) document.documentElement.requestFullscreen?.().catch(() => {}); });

/* ---------- beeld ---------- */
const photoOf = (tid, seed, mood) => { const all = pub.photos?.[tid] || {}; const ok = pub.photook?.[tid] || {}; if (all.blij && ok.blij) return all.blij; const p = Object.entries(all).filter(([k]) => !['blij', 'sip', 'boos'].includes(k) || ok[k]).map(([, v]) => v); return p.length ? p[hash(seed + tid) % p.length] : null; };
const face = (tid, seed, mood) => { const src = photoOf(tid, seed, mood); return src ? `<img class="face" src="${src}" alt="">` : `<span class="face none">${OLIEBOL}</span>`; };
// vijf seconden na STOP valt de vraagtekst over het STOP-bord heen
// de tijd ligt vast per STOP: anders begint het bord opnieuw zodra er iets anders verandert, zoals bij Antwoordfragment
let stopN = null, stopTijd = 0;
const stopRest = () => stopTijd;
function stopKlok() { const n = pub.state?.n || 0; if (n !== stopN) { stopTijd = stopN === null ? Math.min(5000, Math.max(0, 5000 - (Date.now() - n))) : 5000; stopN = n; } }
const qhead = q => `<div class="qmeta">Ronde ${q.round} <i>·</i> Vraag ${q.nr}</div>`;

// wand der schande: de verdrietige foto krijgt elke keer een ander absurd effect
const FX = ['rek', 'plet', 'alien', 'spiegel', 'kop', 'gefrituurd', 'bol'];
function absurd(tid, seed) {
  const src = photoOf(tid, seed, 'sip'); if (!src) return face(tid, seed, 'sip');
  const fx = FX[hash(seed + tid + 'fx') % FX.length];
  const inner = fx === 'spiegel' ? `<i style="background-image:url(${src})"></i><i style="background-image:url(${src})"></i>` : `<img src="${src}" alt="">`;
  return `<span class="face fx fx-${fx}">${inner}</span>`;
}

function rankHtml(final) {
  const r = ranking(pub.teams, pub.scores), n = r.length, plan = rankPlan(n, final);
  const klaar = lastPhase === (final ? 'final' : 'standings') && Date.now() > rankKlaar; // na de onthulling niet nog een keer laten invliegen
  return `<div class="standings ${final ? 'final' : ''} ${klaar ? 'klaar' : ''}">
    <h1>${final ? 'De eindstand' : `Tussenstand na ronde ${pub.q?.round ?? ''}`}</h1>
    <ol>${r.map((t, i) => `<li class="${i === 0 ? 'first' : i === n - 1 && n > 1 ? 'last' : ''}" style="--kant:${i % 2 ? -1 : 1};animation-delay:${klaar ? 0 : plan.op(i).toFixed(2)}s">
      <span class="pos">${i + 1}</span>${face(t.id, 'rank', i === 0 ? 'blij' : i === n - 1 && n > 1 ? 'boos' : i < n / 2 ? 'blij' : 'sip')}
      <span class="who"><b>${esc(teamName(t))}</b></span>
      ${final ? '' : `<span class="delta">+${fmtPts(t.round)}</span>`}<span class="pts">${fmtPts(t.total)}</span></li>`).join('')}</ol></div>`;
}

function view() {
  const ph = pub.state?.phase || 'lobby', q = pub.q, teams = sortTeams(pub.teams), rv = pub.reveal;
  if (pub.meta?.started && ph === 'round') return `<div class="roundcard"><p class="jury">De Paco Ciao Kwis</p><h1>Ronde <em>${pub.state.round}</em></h1><div class="worth">${pub.state.count} vragen</div></div>`;
  if (!pub.meta?.started || ph === 'lobby' || !q) {
    // een teamkaart komt pas in beeld als het team klaar is: naam en drie goedgekeurde foto's
    const klaar = teams.filter(t => pub.meta?.started || (t.name && ['blij'].every(m => pub.photos?.[t.id]?.[m] && pub.photook?.[t.id]?.[m])));
    const kaarten = klaar.map(t => { const nieuw = !getoond.has(t.id); getoond.add(t.id); return `<div class="tcard ${nieuw ? 'nieuw' : ''}">${face(t.id, 'lobby', 'blij')}<b>${esc(teamName(t))}</b></div>`; }).join('');
    return `<div class="lobby">
      <h1>De Paco Ciao <em>Kwis</em></h1>
      <div class="teams" style="--n:${Math.max(4, teams.length)}">${kaarten}</div>
      ${pub.countdown?.end && !pub.meta?.started ? `<p class="startklok">De kwis start over <b id="startklok" data-end="${pub.countdown.end}"></b></p>` : ''}</div>`;
  }
  // één vast kader voor vraagnummer, vraag en antwoord: het beeld blijft rustig, STOP valt er helemaal overheen
  const fs = t => { const n = String(t ?? '').length; return n <= 14 ? 12 : n <= 30 ? 9 : n <= 70 ? 6.5 : n <= 130 ? 5 : 4; };
  // meer regels (Enter in de cel, of " / " ertussen) komen onder elkaar, zo groot als in het vak past
  const regel = (t, cls = '') => {
    const rs = String(t ?? '').split(/\r?\n|\s\/\s/).map(x => x.trim()).filter(Boolean);
    if (rs.length < 2) return `<span class="${cls}" style="font-size:${fs(t)}vh">${esc(t)}</span>`;
    const langst = Math.max(...rs.map(x => x.length));
    const maat = Math.max(3, Math.min(9, 26 / rs.length, 280 / langst)).toFixed(1);
    return `<span class="${cls} regels" style="font-size:${maat}vh">${rs.map(x => `<span>${esc(x)}</span>`).join('')}</span>`;
  };
  if (ph === 'question' || ph === 'closed') { const rest = ph === 'closed' ? stopRest() : 0; const nr = 'Vraag ' + q.nr; const foto = q.fotoAan && (q.photo || q.photoFile && local.get(String(q.photoFile).toLowerCase())) || ''; return `<div class="question ${ph}" style="--rest:${rest}ms">
      ${qhead(q)}
      <div class="vakwrap"><h1 class="vak">${!q.hide ? regel(q.text) : regel(nr)}</h1>
        ${rest > 0 ? `<div class="stopstamp" style="--rest:${rest}ms">STOP!</div>` : ''}</div>
      <div class="onder"><div class="worth">${fmtPts(q.points)} punt${q.points === 1 ? '' : 'en'}${q.type === 'benadering' ? ' · wie zit er het dichtst bij?' : ''}</div></div></div>`; }
  if (ph === 'answer' && rv) {
    const good = teams.filter(t => rv.results?.[t.id]?.pts > 0);
    return `<div class="answer">${qhead(q)}
      <div class="vakwrap"><h1 class="vak">${regel(rv.answer, 'antw')}</h1></div>
      <div class="onder"><div class="goodrow">${good.length ? good.map((t, i) => `<div class="gcard" style="animation-delay:${1 + i * 0.35}s">${face(t.id, q.id, 'blij')}<b>${esc(teamName(t))}</b><em>+${fmtPts(rv.results[t.id].pts)}</em></div>`).join('') : `<p class="nobody">Niemand goed</p>`}</div></div></div>`;
  }
  if (ph === 'wrong' && rv) {
    const bad = teams.filter(t => { const r = rv.results?.[t.id]; return r && (!r.okA || (q.textB && !r.okB)); });
    return `<div class="wrong"><p class="qsmall"><b>${esc(rv.answer)}${rv.answerB ? ' / ' + esc(rv.answerB) : ''}</b></p>
      <div class="shame" style="--n:${Math.max(3, bad.length)}">${bad.length ? bad.map((t, i) => { const r = rv.results[t.id]; const said = [!r.okA ? r.a : null, q.textB && !r.okB ? r.b : null].filter(x => x !== null); const empty = said.every(s => !s);
        return `<div class="scard" style="animation-delay:${i * 0.9}s;--tilt:${(hash(t.id + q.id) % 7) - 3}deg">${face(t.id, q.id + 'w', 'sip')}
          <div><b>${esc(teamName(t))}</b><q>${empty ? "niets ingevuld" : esc(said.filter(Boolean).join(" / "))}</q></div></div>`; }).join('')
        : '<p class="nobody">Niemand fout</p>'}</div></div>`;
  }
  if (ph === 'drum') return `<div class="drum"><div class="drums">🥁</div><h1>Tromgeroffel…</h1></div>`;
  if (ph === 'standings') return rankHtml(false);
  if (ph === 'final') {
    const wacht = lastPhase === 'final' && Date.now() > rankKlaar ? 0 : rankPlan(ranking(pub.teams, pub.scores).length, true).top + RAAK; // vuurwerk pas als de winnaar er staat
    return rankHtml(true) + `<div class="fireworks">${[0, 0.5, 1, 1.4, 1.8].map(x => `<i style="animation-delay:${(wacht + x).toFixed(2)}s"></i>`).join('')}</div>`;
  }
  return '';
}

function stripHtml() {
  const q = pub.q, ph = pub.state?.phase;
  if (!['round', 'question', 'closed'].includes(ph)) return '';
  return sortTeams(pub.teams).map(t => {
    const a = ph === 'question' && q ? pub.answers?.[q.id]?.[t.id] : null, on = isAlive(t.id);
    return `<span class="chip ${!on ? 'off' : a?.sent ? 'in' : (a?.a || a?.b) ? 'busy' : ''}"><i></i><b>${esc(teamName(t))}</b><em>${!on ? 'niet in de app' : a?.sent ? '✓' : (a?.a || a?.b) ? '…' : ''}</em></span>`;
  }).join('');
}

// Een team is "alive" als de captain-app korter dan 12 s geleden een hartslag stuurde.
const seen = {}, beat = {};
function trackAlive() {
  for (const [tid, v] of Object.entries(pub.alive || {})) if (beat[tid] !== v) { beat[tid] = v; seen[tid] = v ? Date.now() : 0; }
}
const isAlive = tid => params.get('sb') ? tid !== 't4' : Date.now() - (seen[tid] || 0) < 12000;
setInterval(() => setHtml(strip, stripHtml()), 2000);

let lastPhase = null, lastMusic = null, fotoMist = '';
function render() {
  const ph = pub.state?.phase || 'lobby';
  document.body.dataset.phase = ph;
  trackAlive(); stopKlok();
  setHtml(stage, view()); setHtml(strip, stripHtml());
  if (ph !== lastPhase) {
    if (ph === 'drum') startDrum(); else if (lastPhase === 'drum') stopDrum();
    if (ph === 'standings' || ph === 'final') rankSound(ph === 'final'); else stopStand();
    lastPhase = ph;
  }
  // foto bij de vraag: beeldvullend zolang de vraag open staat
  { const fq = ph === 'question' && pub.q?.fotoAan ? pub.q : null, src = fq ? fq.photo || (fq.photoFile && local.get(String(fq.photoFile).toLowerCase())) || '' : '', el = $('#fotogroot');
    if (el.dataset.src !== src) { el.dataset.src = src; el.hidden = !src; el.innerHTML = src ? `<img src="${src}" alt="">` : ''; } }
  { const z = !!pub.zwart && !pub.karaoke?.on; $('#zwart').hidden = !z; document.body.classList.toggle('zwartbeeld', z); }
  karaoke(); showTik();
  // na verversen speelt een oude opdracht niet opnieuw; alleen een nieuwe tik start iets
  // naar de foute antwoorden terwijl de clip nog loopt: het beeld gaat weg, het geluid loopt door
  { const ph = pub.state?.phase; if (ph !== vorigePh) { $('#video').classList.toggle('achter', ph === 'wrong'); vorigePh = ph; } }
  const mn = pub.music?.n || 0;
  if (lastMusic === null) { lastMusic = mn; if (pub.meldscherm) store.set(`pub/${gid}/meldscherm`, null); } else if (mn !== lastMusic) { lastMusic = mn; music(pub.music); }
  // foto gestart maar niet gevonden: zeg het, in plaats van stil niets tonen
  { const fq = ph === 'question' && pub.q?.fotoAan ? pub.q : null, mist = fq?.photoFile && !fq.photo && !local.get(String(fq.photoFile).toLowerCase()) ? mistTekst(fq.photoFile) : '';
    if (mist !== fotoMist) { fotoMist = mist; if (mist) melding(mist); } }
  { const wil = String(pub.klaar || '').split(' ').filter(Boolean); if (wil.join(' ') !== ytWil.join(' ')) { ytWil = wil; zetKlaar(); } }
  // zet de mp3 van deze vraag alvast klaar, zodat Speel zonder wachten start
  const pre = pub.q?.pre || [], wil = ph === 'question' ? pre[0] : ph === 'closed' || ph === 'answer' ? pre[1] ?? pre[0] : null;
  if (wil && player.paused && lastPre !== pub.q.id + ':' + wil) { lastPre = pub.q.id + ':' + wil; const u = opHash.get(wil); if (u && player.src !== u) { clip = null; player.onloadedmetadata = null; player.src = u; player.load(); } }
}

// het kieslijstje van de browser haalt het scherm uit volledig beeld: zet het terug, anders bij de eerstvolgende klik
const inVenster = !!params.get('venster'); // gewoon venster dat van buitenaf over de schermrand wordt geschoven (deelbalk uit beeld)
const volBeeld = () => { if (!inVenster && !document.fullscreenElement && !$('#gate')) document.documentElement.requestFullscreen?.().catch(() => {}); };
document.addEventListener('click', e => { if (!kBezig && !e.target.closest('#kkies, #kvoor')) volBeeld(); }); // niet tijdens het kieslijstje: dat kan dan vastlopen
let kBezig = false;

// ---------- jukebox en straf-/extra punten: een laag over alles heen; daarna staat er weer wat er stond ----------
const STRAF = { id: 'KH0xYhqnxrQ', start: 9, end: 17 }; // de VAR-video zodra de supervisor straf- en extra punten opent
let sBeurt = 0, sYt = null, sTick = null, sWacht = [], nuJuke = 0, sEerst = true, lastJuke = 0, lastEffect = 0, lastState = 0, lastJury = 0, jury = null;
// het scherm meldt dat de clip klaar is, met hetzelfde nummer: een nieuwere opdracht blijft zo staan
const jukeKlaar = (n, fout) => { if (pub.juke?.n === n && pub.juke.cmd === 'play') store.update(`pub/${gid}/juke`, { cmd: 'stop', fout: fout || null }); };
function stopShow(fout) {
  sBeurt++; clearInterval(sTick); sTick = null; sWacht.forEach(clearTimeout); sWacht = [];
  try { sYt?.destroy(); } catch {} sYt = null;
  const v = $('#show video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
  jury = null; $('#show').hidden = true; $('#show').innerHTML = '';
  if (nuJuke) { const n = nuJuke; nuJuke = 0; jukeKlaar(n, fout); }
}
function openShow() { stopShow(); stopVideo(); player.pause(); clip = null; $('#show').hidden = false; return sBeurt; }
const straks = (ms, f) => sWacht.push(setTimeout(f, ms));
async function showYt(m, klaar) {
  const beurt = sBeurt; $('#show').innerHTML = '<div class="svak"><div id="showyt"></div></div>';
  const YT = await loadYt(); if (beurt !== sBeurt) return;
  const start = m.start || 0, end = m.end > start ? m.end : 0, mijn = f => (...a) => { if (beurt === sBeurt) f(...a); };
  const af = mijn(klaar); let begonnen = false, stil = 0; // stil: 1 = zonder geluid gestart omdat de browser hem tegenhield, 2 = geluid weer geprobeerd, 3 = blijft stil
  sYt = new YT.Player('showyt', { videoId: m.id, width: '100%', height: '100%',
    playerVars: { autoplay: 1, controls: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, disablekb: 1, fs: 0, playsinline: 1, start },
    events: { onReady: mijn(e => { e.target.unMute(); e.target.playVideo(); }), // niet spoelen: 'start' staat al goed, en spoelen tijdens een reclame laat hem hangen
      onError: e => af([101, 150].includes(e.data) ? 'Deze YouTube-video mag niet buiten YouTube worden afgespeeld.' : 'YouTube kan deze video niet afspelen.'),
      onStateChange: mijn(e => {
        if (e.data === 1) { begonnen = true; if (stil === 1) { stil = 2; straks(400, () => { if (beurt === sBeurt) sYt.unMute(); }); } }
        if (e.data === 2 && stil === 2) { stil = 3; sYt.mute(); sYt.playVideo(); } // geluid mag niet: dan liever beeld zonder geluid dan stilstaan
        if (e.data === 0) af(); }) } });
  straks(2500, () => { if (beurt === sBeurt && !begonnen && sYt?.mute) { stil = 1; sYt.mute(); sYt.playVideo(); } }); // zonder geluid mag een video altijd starten
  sTick = setInterval(() => { if (beurt === sBeurt && end && sYt?.getCurrentTime && sYt.getCurrentTime() >= end) af(); }, 150);
  for (const ms of [3000, 7000, 12000]) straks(ms, () => { if (beurt === sBeurt && !begonnen) sYt?.playVideo?.(); }); // blijft hij stilstaan, dan nog een zetje
  straks(25000, () => { if (!begonnen) af('YouTube start niet. Controleer het internet op de schermlaptop.'); });
}
function startJuke(m) {
  const fout = $('#gate') ? 'Het scherm is nog niet gestart. Klik daar op Start het scherm.' : !ev.hidden ? 'De aftelvideo loopt.' : m.soort === 'mp4' && !videos.has(m.file) ? `${m.file} staat niet in de map op het scherm. Kies daar de map opnieuw.` : '';
  // alleen melden, niet op gestopt zetten: een ander scherm kan de clip wel spelen, en dan moet Stop blijven werken
  if (fout) { stopShow(); return store.update(`pub/${gid}/juke`, { fout }); }
  const beurt = openShow(); nuJuke = m.n;
  straks(1500, () => { if (nuJuke === m.n && pub.juke?.n === m.n && pub.juke.fout) store.update(`pub/${gid}/juke`, { fout: null }); }); // dit scherm speelt wel
  if (m.soort === 'yt') return showYt(m, f => stopShow(f));
  const v = document.createElement('video'); v.playsInline = true; v.src = videos.get(m.file);
  v.onended = () => { if (beurt === sBeurt) stopShow(); };
  v.onerror = () => { if (beurt === sBeurt) stopShow(`${m.file} kan niet worden afgespeeld.`); };
  $('#show').append(v); v.play().catch(() => { if (beurt === sBeurt) stopShow('De browser blokkeert de video. Klik één keer op het scherm.'); });
}
const videoWeg = () => { $('#show video')?.pause(); clearInterval(sTick); sTick = null; sWacht.forEach(clearTimeout); sWacht = []; try { sYt?.destroy(); } catch {} sYt = null; };
function puntKaart(x) {
  videoWeg(); jury = null;
  const t = { id: x.tid, ...pub.teams?.[x.tid] }, straf = x.pts < 0, beurt = sBeurt, foto = photoOf(x.tid, 'punten', straf ? 'sip' : 'blij');
  const snippers = straf ? '' : Array.from({ length: 70 }, (_, i) => `<i style="left:${(i * 37) % 100}%;--d:${(i % 14) * 0.13}s;--v:${2.4 + (i % 5) * 0.4}s;--k:${['#ffc83d', '#3ddc97', '#ff4d8d', '#fff', '#5bb8ff'][i % 5]}"></i>`).join('');
  $('#show').innerHTML = `<div class="puntkaart ${straf ? 'straf' : 'extra'}">${snippers ? `<div class="snippers">${snippers}</div>` : ''}
    <h1>${straf ? 'Strafpunten' : 'Extra punten'}</h1>${foto ? `<img src="${foto}" alt="">` : `<span class="geenfoto">${OLIEBOL}</span>`}<b>${esc(teamName(t))}</b><em>${straf ? '−' : '+'}${fmtPts(Math.abs(x.pts))}</em></div>`;
  const c = ctx().currentTime;
  if (straf) { [330, 294, 262, 196].forEach((f, i) => toon(c + i * 0.32, f, i === 3 ? 1.4 : 0.35, 0.35)); noise(c + 0.96, 0.5, 0.9, 'lowpass', 110); }
  else { [392, 523, 659, 784].forEach((f, i) => toon(c + i * 0.13, f, i === 3 ? 1.2 : 0.3, 0.3)); crash(); }
  straks(7000, () => { if (beurt === sBeurt) stopShow(); });
}
// staat de strafvideo als bestand in de map, dan gaat die voor: start meteen en zonder reclame
const strafBestand = () => [...videos.keys()].find(n => /strafpunten|inside var/i.test(n));
function showBestand(naam, klaar, mislukt) {
  const beurt = sBeurt, v = document.createElement('video'); v.playsInline = true; v.src = videos.get(naam);
  let eind = 0;
  v.onloadedmetadata = () => { if (beurt === sBeurt && v.duration > STRAF.end) { v.currentTime = STRAF.start; eind = STRAF.end; } }; // de hele video: alleen het stukje
  v.onended = () => { if (beurt === sBeurt) klaar(); };
  const stuk = () => { if (beurt === sBeurt && v.isConnected) mislukt(); }; v.onerror = stuk;
  $('#show').replaceChildren(v); v.play().catch(stuk);
  sTick = setInterval(() => { if (beurt === sBeurt && eind && v.currentTime >= eind) klaar(); }, 100);
}
// straf- of extra punten geopend: de video start meteen, intussen kiest de supervisor het team en de punten
function startJury() {
  if ($('#gate') || !ev.hidden) return;
  const beurt = openShow(), mij = jury = { punt: null };
  const klaar = () => { if (beurt !== sBeurt || jury !== mij) return; if (mij.punt) puntKaart(mij.punt); else stopShow(); };
  const viaYt = () => { videoWeg(); showYt(STRAF, klaar); straks(60000, klaar); };
  const naam = strafBestand(); if (naam) showBestand(naam, klaar, viaYt); else viaYt();
}
function startEffect(x) {
  if ($('#gate') || !ev.hidden || !pub.teams?.[x.tid]) return;
  if (jury) { jury.punt = x; return; } // eerst de video uit, dan de kaart
  openShow(); puntKaart(x);
}
function showTik() {
  const j = pub.juke?.n || 0, x = pub.effect?.n || 0, s = pub.state?.n || 0, y = pub.jury?.n || 0;
  if (sEerst) { sEerst = false; lastJuke = j; lastEffect = x; lastState = s; lastJury = y; return; } // na verversen niets opnieuw afspelen
  if (s !== lastState) { lastState = s; if (!$('#show').hidden) stopShow(); }
  if (j !== lastJuke) { lastJuke = j; if (pub.juke?.cmd === 'play') startJuke(pub.juke); else if (nuJuke) stopShow(); }
  if (y !== lastJury) { lastJury = y; if (pub.jury?.open) startJury(); else if (jury && x === lastEffect) stopShow(); }
  if (x !== lastEffect) { lastEffect = x; if (pub.effect) startEffect(pub.effect); }
}

// ---------- aftelvideo: start vanzelf op de ingestelde starttijd en speelt helemaal uit ----------
const ev = $('#eindvideo'); let evFile = '', evDur = 0;
function meldVideos() { if (gid) store.update(`pub/${gid}/eindinfo`, { videos: [...videos.keys()].join('|'), n: Date.now() }); }
function eindTik() {
  const e = pub.eind, weg = () => { if (!ev.hidden) { ev.pause(); ev.hidden = true; } };
  if (!e?.file || !videos.has(e.file)) { weg(); return; }
  if (evFile !== e.file) { evFile = e.file; evDur = 0; ev.src = videos.get(e.file); ev.load(); }
  const dur = ev.duration; if (!(dur > 0) || !isFinite(dur)) return;
  if (evDur !== dur) { evDur = dur; store.update(`pub/${gid}/eindinfo`, { dur, file: e.file }); }
  const nu = Date.now(), proef = e.test && nu < e.test + dur * 1000 ? e.test : 0, begin = proef || (e.on && e.start) || 0; // een test gaat voor
  if (!begin) { weg(); return; }
  const t = (nu - begin) / 1000;
  if (t < 0 || t >= dur) { weg(); return; }
  if (ev.hidden) { stopShow(); stopVideo(); ev.hidden = false; player.pause(); ev.currentTime = t; ev.play().catch(() => {}); }
  else if (!ev.seeking && (ev.paused || Math.abs(ev.currentTime - t) > 0.4)) { ev.currentTime = t; ev.play().catch(() => {}); }
}
setInterval(eindTik, 200);

// ---------- ondertitels: een .srt in de map met dezelfde naam als de video, zin voor zin onderin beeld ----------
setInterval(() => {
  const juke = $('#show video'), v = !ev.hidden ? ev : juke, naam = !ev.hidden ? evFile : juke ? pub.juke?.file || '' : '';
  const regel = v && ondertitels.get(kaal(naam))?.find(x => v.currentTime >= x.van && v.currentTime < x.tot), el = $('#ondertitel'), tekst = regel ? regel.tekst : '';
  if (el.textContent !== tekst) el.textContent = tekst;
}, 100);

// ---------- karaoke: het scherm neemt een venster van deze laptop over (bijv. Spotify met songtekst) ----------
let kStream = null, kAan = false;
const kFout = t => { const m = $('#melding'); m.textContent = t; m.hidden = !t; if (t) setTimeout(() => { if (m.textContent === t) m.hidden = true; }, 15000); };
async function kiesVenster() {
  if (kBezig) return; kBezig = true;
  try {
    // de kwis blijft vooraan: de browser springt na het kiezen niet naar het gedeelde tabblad of venster
    const opt = { video: { frameRate: 30, displaySurface: 'window' }, audio: false };
    if (window.CaptureController) { opt.controller = new CaptureController(); }
    const p = navigator.mediaDevices.getDisplayMedia(opt);
    const s = await p;
    try { opt.controller?.setFocusBehavior('no-focus-change'); } catch { /* te laat of niet ondersteund */ }
    kStream?.getTracks().forEach(t => t.stop());
    kStream = s; s.getVideoTracks()[0].addEventListener('ended', () => { if (kStream === s) { kStream = null; karaoke(); } });
    const v = $('#kvideo'); v.srcObject = s; v.play().catch(() => {});
  } catch { /* geen venster gekozen */ }
  kBezig = false;
  volBeeld();
  $('#kvol').hidden = inVenster || !kStream || !!document.fullscreenElement || !!$('#gate');
  karaoke();
}
function karaoke() {
  const k = pub.karaoke, el = $('#karaoke'), aan = !!k?.on;
  el.hidden = !aan; document.body.classList.toggle('kar', aan);
  const net = aan && !kAan; kAan = aan;
  if (!aan) return; // het gekozen venster blijft gekoppeld, zodat je kunt wisselen tussen kwis en karaoke
  // een verborgen video staat stil: koppel het beeld opnieuw zodra karaoke weer aan gaat
  if (kStream && $('#kvideo').paused) $('#kvideo').play().catch(() => {});
  $('#kkies').hidden = !!kStream; $('#kvideo').hidden = !kStream;
  $('#kvideo').style.transform = `translate(${k.x || 0}%, ${k.y || 0}%) scale(${k.zoom || 1})`;
  $('#kvideo').style.filter = k.kleur ? '' : `grayscale(1) contrast(${k.contrast || 3})`;
}
$('#kkies').addEventListener('click', kiesVenster);
// waakhond: loopt het karaokebeeld niet meer terwijl het venster nog gekoppeld is, koppel het dan vanzelf opnieuw
let kFrame = Date.now(), kAantal = 0, kMeld = 0;
const kTel = () => { kFrame = Date.now(); kAantal++; $('#kvideo').requestVideoFrameCallback?.(kTel); };
$('#kvideo').requestVideoFrameCallback?.(kTel);
setInterval(() => {
  const v = $('#kvideo'); if (!kStream) return;
  const tr = kStream.getVideoTracks()[0];
  if (gid && Date.now() - kMeld > 3000) { kMeld = Date.now(); const s = tr?.getSettings?.() || {}; store.set(`pub/${gid}/karinfo`, { n: kMeld, beelden: kAantal, sinds: Math.round((kMeld - kFrame) / 100) / 10, stil: !!tr?.muted, staat: tr?.readyState || '', pauze: v.paused, breed: v.videoWidth, soort: s.displaySurface || '', naam: tr?.label || '', zichtbaar: document.visibilityState, aan: kAan, vol: !!document.fullscreenElement, rand: Math.round((outerHeight - innerHeight) * devicePixelRatio), zij: Math.round((outerWidth - innerWidth) * devicePixelRatio), binnen: Math.round(innerHeight * devicePixelRatio), binnenb: Math.round(innerWidth * devicePixelRatio), scherm: Math.round(screen.height * devicePixelRatio), schermb: Math.round(screen.width * devicePixelRatio), t: Math.round(v.currentTime) }); }
  if (!tr || tr.readyState === 'ended') { kStream = null; karaoke(); return; } // delen gestopt: de kiesknop komt terug
  if (!v.srcObject) v.srcObject = kStream;
  if (v.paused) v.play().catch(() => {});
  if (Date.now() - kFrame > 12000) { kFrame = Date.now(); v.srcObject = new MediaStream([tr]); v.play().catch(() => {}); $('#kvideo').requestVideoFrameCallback?.(kTel); }
}, 1000);

$('#kvol').addEventListener('click', () => { $('#kvol').hidden = true; });
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) $('#kvol').hidden = true; else if (kStream && !inVenster && !$('#gate')) $('#kvol').hidden = false; });
$('#kvoor').addEventListener('click', async () => { await kiesVenster(); $('#kvoor').textContent = kStream ? '🎤 Spotify gekozen ✓' : '🎤 Kies alvast Spotify voor karaoke'; });

store.on(`pub/${gid}`,
 v => { pub = v || {}; render(); });

// Aftelklok naar 2027 onder het logo
(function () {
  const el = document.getElementById('klok');
  if (!el) return;
  const doel = new Date(2027, 0, 1, 0, 0, 0).getTime();
  const p = n => String(n).padStart(2, '0');
  function tik() {
    let s = Math.floor((doel - Date.now()) / 1000);
    el.style.display = s <= 0 ? 'none' : ''; // op 1 januari is de klok weg
    if (s <= 0) return;
    const laatste = s < 86400; s %= 86400; // op de avond zelf tellen alleen uren, minuten en seconden
    const u = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    el.textContent = `${p(u)}:${p(m)}:${p(sec)}`;
    el.classList.toggle('spannend', laatste && u === 0 && m < 10);
  }
  tik(); setInterval(tik, 1000);
})();

// Aftelklok in de lobby: "De kwis start over mm:ss"
setInterval(() => {
  const el = document.getElementById('startklok'); if (!el) return;
  const s = Math.max(0, Math.ceil((+el.dataset.end - Date.now()) / 1000));
  const t = s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  if (s > 0) el.textContent = t; else el.parentElement.textContent = 'De kwis begint!';
  el.parentElement?.classList.toggle('bijna', s > 0 && s <= 60);
}, 250);
