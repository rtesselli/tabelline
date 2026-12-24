'use strict';

const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ROUND = 10;
// Secondi per rispondere ("calmo" = senza tempo)
const TIME = {
  lampo: { normale: 15, veloce: 8 },
  griglia: { normale: 30, veloce: 20 },
  vf: { normale: 10, veloce: 6 },
  mancante: { normale: 20, veloce: 12 },
};
// Per quanti secondi si vede la griglia quando "sparisce"
const VANISH_MS = { calmo: 5000, normale: 4000, veloce: 3000 };
const GRID_EMOJI = ['🍎', '🍓', '⭐', '🐞', '🍪', '🐟', '⚽', '🌸', '🧁', '🐣'];
const PRAISE = ['Bravo! 🎉', 'Esatto! ⭐', 'Fantastico! 🚀', 'Giusto! 👏', 'Super! 💪', 'Perfetto! 🌟'];

let settings = loadSettings();

const G = {
  game: null, qs: [], i: 0, results: [], streak: 0, bestStreak: 0,
  q: null, input: '', phase: 'idle', token: 0, raf: null, deadline: 0, waits: [],
};

const rand = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[rand(arr.length)];

/* ================= Menu ================= */

function buildMenu() {
  const box = $('pickTables');
  for (let n = 1; n <= 10; n++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'num';
    b.textContent = n;
    b.dataset.n = n;
    b.addEventListener('click', () => {
      const set = new Set(settings.tables || []);
      if (set.has(n)) set.delete(n); else set.add(n);
      settings.tables = [...set].sort((x, y) => x - y);
      saveSettings(settings);
      renderMenu();
    });
    box.appendChild(b);
  }
  $('allTables').addEventListener('click', () => { settings.tables = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; saveSettings(settings); renderMenu(); });
  $('noTables').addEventListener('click', () => { settings.tables = []; saveSettings(settings); renderMenu(); });

  $('pickSpeed').addEventListener('click', (e) => {
    const b = e.target.closest('[data-speed]');
    if (!b) return;
    settings.speed = b.dataset.speed;
    saveSettings(settings);
    renderMenu();
  });

  $('optAudio').addEventListener('change', (e) => { settings.audio = e.target.checked; saveSettings(settings); });
  $('optZero').addEventListener('change', (e) => { settings.zero = e.target.checked; saveSettings(settings); });
  if (!canSpeak) $('optAudio').closest('label').hidden = true;

  const list = $('gameList');
  for (const g of GAMES) {
    const card = document.createElement('div');
    card.className = 'game card';
    card.innerHTML = `
      <button type="button" class="game-play" data-game="${g.id}">
        <span class="game-icon">${g.icon}</span>
        <span class="game-name">${g.name}</span>
        <span class="game-desc">${g.desc}</span>
        <span class="game-best" data-best="${g.id}"></span>
      </button>
      ${g.id === 'griglia' ? '<label class="switch small"><input id="optVanish" type="checkbox"><span></span> 👀 La griglia sparisce (più difficile)</label>' : ''}`;
    list.appendChild(card);
  }
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-game]');
    if (b && !b.disabled) startGame(b.dataset.game);
  });
  $('optVanish').addEventListener('change', (e) => { settings.vanish = e.target.checked; saveSettings(settings); });
}

function renderMenu() {
  const tables = settings.tables || [];
  $('pickTables').querySelectorAll('.num').forEach((b) => b.setAttribute('aria-pressed', tables.includes(+b.dataset.n)));
  $('pickSpeed').querySelectorAll('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.speed === settings.speed));
  $('optAudio').checked = settings.audio;
  $('optZero').checked = settings.zero;
  $('optVanish').checked = settings.vanish;

  const none = tables.length === 0;
  $('tablesCard').classList.toggle('attention', none);
  $('tablesHint').textContent = settings.tables === null
    ? 'Prima di giocare, tocca i numeri delle tabelline che hai già imparato! 👇'
    : none
      ? 'Scegli almeno una tabellina per poter giocare. 👇'
      : 'Le domande useranno solo queste tabelline. Puoi cambiarle quando vuoi.';

  const trophies = loadTrophies();
  document.querySelectorAll('[data-game]').forEach((b) => { b.disabled = none; });
  document.querySelectorAll('[data-best]').forEach((el) => {
    const got = trophies[el.dataset.best] || {};
    const best = [...TIERS].reverse().find((t) => got[t.id]);
    el.innerHTML = best ? `${trophySVG(best, 28)} Miglior trofeo: ${best.name}` : '';
  });
}

/* ================= Domande ================= */

// Tutte le moltiplicazioni possibili con le tabelline scelte (3×7 e 7×3 contano una volta sola)
function buildPool(game) {
  const min = settings.zero && (game === 'lampo' || game === 'vf') ? 0 : 1;
  const map = new Map();
  for (const t of settings.tables) {
    for (let k = min; k <= 10; k++) map.set(factKey(t, k), [Math.min(t, k), Math.max(t, k)]);
  }
  return [...map.entries()];
}

// Le moltiplicazioni sbagliate di recente escono più spesso (ripasso degli errori)
function weight(stat) {
  if (!stat) return 1.5;
  const recentKo = stat.last.filter((x) => !x).length;
  const lvl = factLevel(stat);
  return 1 + recentKo * 2 + (lvl === 'ripassa' ? 3 : 0) - (lvl === 'imparata' ? 0.5 : 0);
}

function chooseFacts(game) {
  const pool = buildPool(game);
  const stats = loadStats();
  const out = [];
  let avail = [];
  while (out.length < ROUND) {
    if (!avail.length) {
      // Pool esaurito: si ricomincia, evitando di ripetere subito l'ultima domanda
      avail = pool.slice();
      if (out.length && avail.length > 1) avail = avail.filter(([k]) => k !== out[out.length - 1].key);
    }
    const ws = avail.map(([k]) => weight(stats[k]));
    let r = Math.random() * ws.reduce((s, w) => s + w, 0);
    let idx = 0;
    while (r > ws[idx] && idx < ws.length - 1) { r -= ws[idx]; idx++; }
    const [key, pair] = avail.splice(idx, 1)[0];
    out.push({ key, pair });
  }
  return out.map(({ pair }) => makeQuestion(game, pair));
}

function wrongValue(a, b) {
  const p = a * b;
  const cand = [a * (b + 1), a * (b - 1), (a + 1) * b, (a - 1) * b, p + 1, p - 1, p + 2, p - 2, p + 10, p - 10];
  const ok = [...new Set(cand)].filter((v) => v >= 0 && v !== p);
  return pick(ok);
}

const slot = '<span id="slot" class="slot">?</span>';

function makeQuestion(game, [x, y]) {
  const [a, b] = Math.random() < 0.5 ? [x, y] : [y, x];
  const p = a * b;
  const q = { game, a, b, p };
  switch (game) {
    case 'lampo':
      q.answer = p;
      q.html = `<div class="eq q-eq"><span class="fa">${a}</span><span class="op">×</span><span class="fb">${b}</span><span class="op">=</span>${slot}</div>`;
      q.speech = `${a} per ${b}`;
      break;
    case 'griglia': {
      q.answer = p;
      const e = pick(GRID_EMOJI);
      q.html = `<div class="qgrid-wrap"><div id="qgrid" class="qgrid" style="--cols:${b}">${`<span>${e}</span>`.repeat(p)}</div></div>
        <div class="eq q-eq small">Quanti sono? ${slot}</div>`;
      q.speech = 'Quanti sono?';
      break;
    }
    case 'mancante':
      if (Math.random() < 0.5) {
        q.answer = b;
        q.html = `<div class="eq q-eq"><span class="fa">${a}</span><span class="op">×</span>${slot}<span class="op">=</span><span class="ok">${p}</span></div>`;
        q.speech = `${a} per quanto fa ${p}?`;
      } else {
        q.answer = a;
        q.html = `<div class="eq q-eq">${slot}<span class="op">×</span><span class="fb">${b}</span><span class="op">=</span><span class="ok">${p}</span></div>`;
        q.speech = `Quanto per ${b} fa ${p}?`;
      }
      break;
    case 'vf': {
      const truth = Math.random() < 0.5;
      const shown = truth ? p : wrongValue(a, b);
      q.answer = truth;
      q.html = `<div class="eq q-eq"><span class="fa">${a}</span><span class="op">×</span><span class="fb">${b}</span><span class="op">=</span><span class="shown">${shown}</span></div>
        <p class="hint big">È giusto?</p>`;
      q.speech = `${a} per ${b} fa ${shown}. Vero o falso?`;
      break;
    }
  }
  return q;
}

/* ================= Partita ================= */

function show(screen) {
  for (const id of ['menu', 'game', 'result']) $(id).hidden = id !== screen;
  window.scrollTo(0, 0);
}

function clearWaits() {
  G.waits.forEach(clearTimeout);
  G.waits = [];
  cancelAnimationFrame(G.raf);
}

function later(fn, ms) {
  const tok = G.token;
  G.waits.push(setTimeout(() => { if (tok === G.token) fn(); }, ms));
}

function startGame(game) {
  $('confetti').innerHTML = '';
  settings = loadSettings();
  if (!settings.tables || !settings.tables.length) return;
  Object.assign(G, { game, qs: chooseFacts(game), i: 0, results: [], streak: 0, bestStreak: 0 });
  updateAudioBtn();
  show('game');
  nextQuestion();
}

function renderDots() {
  let h = '';
  for (let k = 0; k < ROUND; k++) {
    const r = G.results[k];
    const cls = r === true ? 'ok' : r === false ? 'ko' : k === G.i ? 'cur' : '';
    h += `<span class="dot-r ${cls}">${r === true ? '✓' : r === false ? '✗' : ''}</span>`;
  }
  $('dots').innerHTML = h;
  $('qnum').textContent = `Domanda ${Math.min(G.i + 1, ROUND)} di ${ROUND}`;
  $('streak').textContent = G.streak >= 2 ? `🔥 ${G.streak} di fila!` : '';
}

function nextQuestion() {
  clearWaits();
  G.token++;
  if (G.i >= ROUND) { finish(); return; }
  G.q = G.qs[G.i];
  G.input = '';
  G.phase = 'asking';
  $('question').innerHTML = G.q.html;
  $('feedback').hidden = true;
  $('feedback').innerHTML = '';
  const vf = G.q.game === 'vf';
  $('answerKeypad').hidden = vf;
  $('answerVF').hidden = !vf;
  $('answerKeypad').classList.remove('locked');
  $('answerVF').classList.remove('locked');
  renderDots();

  const timed = settings.speed !== 'calmo';
  $('timer').hidden = !timed;
  $('timerBar').style.width = '100%';
  $('timerBar').className = '';

  const tok = G.token;
  if (settings.audio && canSpeak) say(G.q.speech, () => { if (tok === G.token) startTimer(); });
  else startTimer();
}

function startTimer() {
  if (G.phase !== 'asking') return;
  if (G.q.game === 'griglia' && settings.vanish) {
    later(() => { const g = $('qgrid'); if (g && G.phase === 'asking') g.classList.add('gone'); }, VANISH_MS[settings.speed]);
  }
  if (settings.speed === 'calmo') return;
  const total = TIME[G.q.game][settings.speed] * 1000;
  G.deadline = performance.now() + total;
  const bar = $('timerBar');
  const tick = () => {
    const left = G.deadline - performance.now();
    if (left <= 0) {
      bar.style.width = '0%';
      answer(null);
      return;
    }
    const f = left / total;
    bar.style.width = (f * 100) + '%';
    bar.className = f < 0.25 ? 'low' : f < 0.5 ? 'mid' : '';
    G.raf = requestAnimationFrame(tick);
  };
  G.raf = requestAnimationFrame(tick);
}

function typeDigit(d) {
  if (G.phase !== 'asking' || G.q.game === 'vf') return;
  if (G.input.length >= 3) return;
  G.input = (G.input === '0' ? '' : G.input) + d;
  updateSlot();
}

function backspace() {
  if (G.phase !== 'asking') return;
  G.input = G.input.slice(0, -1);
  updateSlot();
}

function updateSlot() {
  const s = $('slot');
  if (!s) return;
  s.textContent = G.input || '?';
  s.classList.toggle('typed', !!G.input);
}

function submit() {
  if (G.phase !== 'asking' || G.input === '') return;
  answer(Number(G.input));
}

function answer(val) {
  if (G.phase !== 'asking') return;
  G.phase = 'feedback';
  clearWaits();
  stopSpeaking();
  const q = G.q;
  const timeout = val === null;
  const correct = !timeout && val === q.answer;

  recordAnswer(q.a, q.b, correct);
  G.results.push(correct);
  G.streak = correct ? G.streak + 1 : 0;
  G.bestStreak = Math.max(G.bestStreak, G.streak);
  $('answerKeypad').classList.add('locked');
  $('answerVF').classList.add('locked');

  const s = $('slot');
  if (s) {
    if (correct) { s.textContent = q.answer; s.className = 'slot right'; }
    else if (q.game !== 'vf') { s.textContent = q.answer; s.className = 'slot fixed'; }
  }
  const g = $('qgrid');
  if (g) g.classList.remove('gone');

  G.i++;
  renderDots();
  // il pallino della domanda appena data, non quello della prossima
  $('qnum').textContent = `Domanda ${G.i} di ${ROUND}`;

  const fb = $('feedback');
  fb.hidden = false;
  if (correct) {
    fb.className = 'feedback good';
    fb.innerHTML = `<p class="fb-title">${pick(PRAISE)}</p>`;
    later(nextQuestion, 1200);
    return;
  }

  let head;
  if (timeout) head = '⏰ Tempo scaduto!';
  else if (q.game === 'vf') head = q.answer ? 'Era vero!' : 'Era falso!';
  else head = 'Non è giusto, ma ci sei quasi!';

  // al posto del tastierino, così la spiegazione resta in vista anche sul telefono
  $('answerKeypad').hidden = true;
  $('answerVF').hidden = true;
  fb.className = 'feedback bad';
  fb.innerHTML = `
    <p class="fb-title">${head}</p>
    <p class="fb-eq"><span class="fa">${q.a}</span> × <span class="fb">${q.b}</span> = <b class="ok">${q.p}</b></p>
    ${q.game === 'griglia' ? `<p class="hint">${q.a} ${q.a === 1 ? 'riga' : 'righe'} da ${q.b}</p>` : miniArray(q.a, q.b)}
    <button id="next" class="btn" type="button">Avanti ▶</button>`;
  $('next').addEventListener('click', nextQuestion);
  $('next').focus({ preventScroll: true });
  if (settings.audio && canSpeak) say(`${q.a} per ${q.b} fa ${q.p}`);
}

// Disegno a righe e colonne per capire il risultato giusto
function miniArray(a, b) {
  if (a === 0 || b === 0) {
    return `<p class="hint">${a === 0 ? `0 preso ${b} volte` : `${a} preso 0 volte`} fa sempre 0!</p>`;
  }
  let dots = '';
  for (let r = 0; r < a; r++) {
    for (let c = 0; c < b; c++) dots += `<span style="--c:${COLORS[r % COLORS.length]}"></span>`;
  }
  return `<div class="mini" style="--cols:${b}" aria-label="${a} righe da ${b} pallini">${dots}</div>
    <p class="hint">${a} ${a === 1 ? 'riga' : 'righe'} da ${b}</p>`;
}
const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0ca678', '#d6336c', '#4263eb', '#66a80f', '#c92a2a'];

function quit() {
  clearWaits();
  G.token++;
  G.phase = 'idle';
  stopSpeaking();
  $('confetti').innerHTML = '';
  renderMenu();
  show('menu');
}

/* ================= Fine partita ================= */

const TIER_TEXT = { bronzo: 'di bronzo', argento: 'd\'argento', oro: 'd\'oro', platino: 'arcobaleno' };

function finish() {
  G.phase = 'done';
  const score = G.results.filter(Boolean).length;
  const tier = tierFor(score);
  if (tier) addTrophy(G.game, tier.id);
  trackCompleted(G.game, tier);

  const records = Store.get('records', {});
  const newRecord = G.bestStreak > (records[G.game] || 0);
  if (newRecord) { records[G.game] = G.bestStreak; Store.set('records', records); }

  $('resTrophy').innerHTML = trophySVG(tier, 170);
  $('resTrophy').className = tier ? 'win ' + tier.id : 'nowin';
  if (tier) {
    $('resTitle').textContent = score === 10 ? 'Perfetto! 10 su 10!' : `Hai fatto ${score} su 10!`;
    $('resText').innerHTML = `Hai vinto il <b>trofeo ${TIER_TEXT[tier.id]}</b>! 🎉`;
    confetti();
  } else {
    $('resTitle').textContent = `Hai fatto ${score} su 10`;
    $('resText').innerHTML = `Ne servono 7 giuste per il trofeo. Riprova, ce la puoi fare! 💪`;
  }
  if (G.bestStreak >= 2) {
    $('resText').innerHTML += `<br>🔥 Serie migliore: ${G.bestStreak} di fila${newRecord ? ' — <b>nuovo record!</b>' : ''}`;
  }
  show('result');
  if (settings.audio && canSpeak) say($('resTitle').textContent + (tier ? ` Trofeo ${TIER_TEXT[tier.id]}!` : ' Riprova!'));
}

// Statistiche anonime su GoatCounter: quale gioco è stato completato e quale trofeo è stato vinto.
// Se lo script non è caricato (es. ad-blocker o pagina aperta in locale) non fa nulla.
function trackCompleted(game, tier) {
  if (!window.goatcounter || !window.goatcounter.count) return;
  const g = GAMES.find((x) => x.id === game);
  window.goatcounter.count({ path: `esercizio-completato-${game}`, title: g ? g.name : game, event: true });
  window.goatcounter.count({
    path: tier ? `trofeo-${tier.name.toLowerCase()}` : 'trofeo-nessuno',
    title: tier ? `Trofeo ${tier.name}` : 'Nessun trofeo',
    event: true,
  });
}

function confetti() {
  if (reduceMotion) return;
  const box = $('confetti');
  const colors = ['#f03e3e', '#f76707', '#f59f00', '#37b24d', '#1c7ed6', '#7048e8', '#d6336c'];
  let h = '';
  for (let k = 0; k < 90; k++) {
    h += `<i style="left:${Math.random() * 100}%;background:${pick(colors)};animation-delay:${Math.random() * 0.8}s;animation-duration:${2.2 + Math.random() * 1.8}s;transform:rotate(${rand(360)}deg)"></i>`;
  }
  box.innerHTML = h;
  setTimeout(() => { box.innerHTML = ''; }, 5000);
}

/* ================= Comandi ================= */

function buildKeypad() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'OK'];
  $('keypad').innerHTML = keys.map((k) => `<button type="button" class="key${k === 'OK' ? ' ok-key' : k === '⌫' ? ' del-key' : ''}" data-k="${k}" aria-label="${k === '⌫' ? 'Cancella' : k}">${k}</button>`).join('');
  $('keypad').addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    const k = b.dataset.k;
    if (k === 'OK') submit();
    else if (k === '⌫') backspace();
    else typeDigit(k);
  });
}

function updateAudioBtn() {
  const b = $('audioToggle');
  b.hidden = !canSpeak;
  b.textContent = settings.audio ? '🔊' : '🔇';
  b.setAttribute('aria-pressed', settings.audio);
  b.setAttribute('aria-label', settings.audio ? 'Voce accesa' : 'Voce spenta');
}

$('audioToggle').addEventListener('click', () => {
  settings.audio = !settings.audio;
  saveSettings(settings);
  updateAudioBtn();
  if (settings.audio && G.phase === 'asking') say(G.q.speech);
  else stopSpeaking();
});

$('btnTrue').addEventListener('click', () => answer(true));
$('btnFalse').addEventListener('click', () => answer(false));
$('quit').addEventListener('click', quit);
$('again').addEventListener('click', () => startGame(G.game));
$('toMenu').addEventListener('click', quit);

document.addEventListener('keydown', (e) => {
  if ($('game').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { quit(); return; }
  if (G.phase === 'asking') {
    if (G.q.game === 'vf') {
      if (e.key === 'v' || e.key === 'V') answer(true);
      else if (e.key === 'f' || e.key === 'F') answer(false);
      return;
    }
    if (/^[0-9]$/.test(e.key)) { typeDigit(e.key); e.preventDefault(); }
    else if (e.key === 'Backspace') { backspace(); e.preventDefault(); }
    else if (e.key === 'Enter') { submit(); e.preventDefault(); }
  } else if (G.phase === 'feedback' && e.key === 'Enter' && $('next')) {
    e.preventDefault();
    nextQuestion();
  }
});

/* ================= Avvio ================= */

buildMenu();
buildKeypad();
renderMenu();
