'use strict';

// Un colore per ogni gruppo: lo stesso colore lega disegno, salto e addizione.
const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0ca678', '#d6336c', '#4263eb', '#66a80f', '#c92a2a'];
const col = (i) => COLORS[i % COLORS.length];

const EMOJI = ['🍎', '🍓', '⭐', '🐞', '🍪', '🐟', '⚽', '🌸'];

const MODES = [
  { id: 'gruppi', label: '🧺 Gruppi' },
  { id: 'righe', label: '🟦 Righe e colonne' },
  { id: 'salti', label: '🐸 Salti' },
  { id: 'tabella', label: '🔢 Tavola pitagorica' },
];

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// a = la tabellina (quanti in ogni gruppo), b = quante volte (quanti gruppi)
const S = { a: 2, b: 3, mode: 'gruppi', step: 0, emoji: '🍎', rotated: false, timer: null, lastStep: 0 };

const $ = (id) => document.getElementById(id);
const viz = $('viz');
let nlX = null; // funzione posizione sulla linea dei numeri

const plural = (n, one, many) => (n === 1 ? one : many);

/* ---------------- Costruzione interfaccia ---------------- */

function buildPickers() {
  for (const [id, key] of [['pickA', 'a'], ['pickB', 'b']]) {
    const box = $(id);
    for (let n = 1; n <= 10; n++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'num';
      btn.textContent = n;
      btn.dataset.n = n;
      btn.addEventListener('click', () => select(key === 'a' ? n : S.a, key === 'b' ? n : S.b));
      box.appendChild(btn);
    }
  }
}

function buildTabs() {
  const box = $('tabs');
  for (const m of MODES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab';
    btn.setAttribute('role', 'tab');
    btn.dataset.mode = m.id;
    btn.textContent = m.label;
    btn.addEventListener('click', () => {
      S.mode = m.id;
      S.rotated = false;
      // Permette link diretti, es. index.html?a=4&b=3&modo=salti
const params = new URLSearchParams(location.search);
const clamp = (v, d) => (Number.isInteger(+v) && +v >= 1 && +v <= 10 ? +v : d);
S.a = clamp(params.get('a'), S.a);
S.b = clamp(params.get('b'), S.b);
if (MODES.some((m) => m.id === params.get('modo'))) S.mode = params.get('modo');

refresh(true);
    });
    box.appendChild(btn);
  }
}

function buildEmojis() {
  const box = $('emojis');
  for (const e of EMOJI) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'emo';
    btn.textContent = e;
    btn.setAttribute('aria-label', 'Usa ' + e);
    btn.addEventListener('click', () => {
      S.emoji = e;
      updateEmojiPicker();
      viz.querySelectorAll(".items span").forEach((el) => { el.textContent = e; });
      applyStep();
    });
    box.appendChild(btn);
  }
}

function updateEmojiPicker() {
  $('emojis').querySelectorAll('.emo').forEach((b) => b.setAttribute('aria-pressed', b.textContent === S.emoji));
}

/* ---------------- Stato ---------------- */

function select(a, b) {
  S.a = a;
  S.b = b;
  S.rotated = false;
  // Permette link diretti, es. index.html?a=4&b=3&modo=salti
const params = new URLSearchParams(location.search);
const clamp = (v, d) => (Number.isInteger(+v) && +v >= 1 && +v <= 10 ? +v : d);
S.a = clamp(params.get('a'), S.a);
S.b = clamp(params.get('b'), S.b);
if (MODES.some((m) => m.id === params.get('modo'))) S.mode = params.get('modo');

refresh(true);
}

function refresh(animate) {
  const { a, b } = S;
  $('pickA').querySelectorAll('.num').forEach((el) => el.setAttribute('aria-pressed', +el.dataset.n === a));
  $('pickB').querySelectorAll('.num').forEach((el) => el.setAttribute('aria-pressed', +el.dataset.n === b));
  $('tabs').querySelectorAll('.tab').forEach((el) => el.setAttribute('aria-selected', el.dataset.mode === S.mode));

  $('eqA').textContent = a;
  $('eqB').textContent = b;
  $('phrase').innerHTML = `il <b class="fa">${a}</b> preso <b class="fb">${b}</b> ${plural(b, 'volta', 'volte')}`;

  renderList();
  renderViz();
  renderSum();

  if (animate) play();
  else applyStep();
}

/* ---------------- Disegni ---------------- */

function renderViz() {
  $('emojis').hidden = S.mode !== 'gruppi';
  $('btnRotate').hidden = S.mode !== 'righe';
  nlX = null;
  ({ gruppi: renderGruppi, righe: renderRighe, salti: renderSalti, tabella: renderTabella })[S.mode]();
}

function renderGruppi() {
  const { a, b } = S;
  const size = a * b > 50 ? 22 : a * b > 24 ? 26 : a * b > 12 ? 32 : 42;
  let h = `<div class="groups" style="--es:${size}px">`;
  for (let i = 0; i < b; i++) {
    h += `<div class="group g-item" data-g="${i}" style="--c:${col(i)}">
      <div class="items" style="--cols:${Math.min(a, 5)}">${S.emoji.repeat(a)}</div>
      <div class="gcount">${(i + 1) * a}</div>
    </div>`;
  }
  viz.innerHTML = h + '</div>';
  // Ogni emoji è una cella della griglia (a gruppi di 5, come le dita di una mano)
  viz.querySelectorAll('.items').forEach((el) => {
    el.innerHTML = Array.from({ length: a }, () => `<span>${S.emoji}</span>`).join('');
  });
}

function renderRighe() {
  const { a, b } = S;
  const avail = Math.max(200, viz.clientWidth - 70);
  const big = Math.max(a, b);
  const cell = Math.max(18, Math.min(46, Math.floor(avail / big)));
  const side = big * cell;

  let dots = '';
  for (let r = 0; r < b; r++) {
    for (let c = 0; c < a; c++) dots += `<span class="dot g-item" data-g="${r}" style="--c:${col(r)}"></span>`;
  }
  viz.innerHTML = `
    <div class="arr-area" style="--cell:${cell}px">
      <div id="capTop" class="cap"></div>
      <div class="arr-row">
        <div id="capLeft" class="cap cap-left"></div>
        <div class="arr-wrap" style="width:${side}px;height:${side}px">
          <div id="arr" class="arr${S.rotated ? ' rot' : ''}" style="grid-template-columns:repeat(${a}, var(--cell))">${dots}</div>
        </div>
      </div>
    </div>`;
  updateCaptions();
}

function updateCaptions() {
  const top = $('capTop');
  const left = $('capLeft');
  if (!top) return;
  const { a, b } = S;
  // Prima di girare: b righe da a. Dopo: a righe da b.
  const cols = S.rotated ? b : a;
  const rows = S.rotated ? a : b;
  top.innerHTML = `${cols} ${plural(cols, 'colonna', 'colonne')}`;
  left.innerHTML = `${rows} ${plural(rows, 'riga', 'righe')}`;
  top.style.color = S.rotated ? 'var(--b)' : 'var(--a)';
  left.style.color = S.rotated ? 'var(--a)' : 'var(--b)';
}

function renderSalti() {
  const { a, b } = S;
  const total = a * b;
  const max = Math.max(total, 10);
  const W = 1000, H = 240, pad = 40, y = 185;
  const u = (W - 2 * pad) / max;
  const X = (n) => pad + n * u;
  nlX = X;

  let s = `<svg class="nl" viewBox="0 0 ${W} ${H}" role="img" aria-label="Linea dei numeri: ${b} salti da ${a}">`;
  s += `<line x1="${pad - 14}" y1="${y}" x2="${W - pad + 14}" y2="${y}" stroke="#2b2d42" stroke-width="4" stroke-linecap="round"/>`;

  for (let n = 0; n <= max; n++) {
    const big = n % a === 0 && n <= total;
    const len = big ? 14 : 7;
    s += `<line x1="${X(n)}" y1="${y - len}" x2="${X(n)}" y2="${y + len}" stroke="#2b2d42" stroke-width="${big ? 3 : 1.5}"/>`;
    if (n === 0) {
      s += `<text x="${X(n)}" y="${y + 42}" text-anchor="middle" class="tl on" fill="#2b2d42">0</text>`;
    } else if (big) {
      const k = n / a - 1;
      s += `<text x="${X(n)}" y="${y + 42}" text-anchor="middle" class="tl" data-g="${k}" fill="${col(k)}">${n}</text>`;
    } else if (max <= 30) {
      s += `<text x="${X(n)}" y="${y + 36}" text-anchor="middle" class="tick-sm">${n}</text>`;
    }
  }

  for (let i = 0; i < b; i++) {
    const x1 = X(i * a), x2 = X((i + 1) * a), mid = (x1 + x2) / 2;
    const hgt = Math.min(115, (x2 - x1) * 0.6 + 18);
    const base = y - 4;
    s += `<path class="arc" data-g="${i}" stroke="${col(i)}" d="M${x1} ${base} Q${mid} ${base - 2 * hgt} ${x2} ${base}"/>`;
    s += `<text class="arc-lbl" data-g="${i}" x="${mid}" y="${base - hgt - 10}" text-anchor="middle" fill="${col(i)}">+${a}</text>`;
  }

  s += `<g id="frog" style="transform:translate(${X(0)}px,0px)"><text class="frog-t" x="0" y="${y - 10}" text-anchor="middle" font-size="44">🐸</text></g>`;
  viz.innerHTML = s + '</svg>';
  viz.querySelectorAll('.arc').forEach((p) => p.style.setProperty('--len', Math.ceil(p.getTotalLength()) + 1));
}

function renderTabella() {
  const { a, b } = S;
  let h = '<div class="ptable-wrap"><div class="ptable">';
  h += '<div class="pc ph corner" aria-hidden="true">×</div>';
  for (let c = 1; c <= 10; c++) {
    h += `<button type="button" class="pc ph${c === a ? ' hlA' : ''}" data-a="${c}" aria-label="Tabellina del ${c}">${c}</button>`;
  }
  for (let r = 1; r <= 10; r++) {
    h += `<button type="button" class="pc ph${r === b ? ' hlB' : ''}" data-b="${r}" aria-label="${r} ${plural(r, 'volta', 'volte')}">${r}</button>`;
    for (let c = 1; c <= 10; c++) {
      const inRect = c <= a && r <= b;
      let cls = 'pc';
      let extra = '';
      if (inRect) {
        cls += ' rc';
        if (c === a && r === b) cls += ' ans';
        extra = ` data-g="${r - 1}" style="--c:${col(r - 1)}"`;
      } else if (c === a) {
        cls += ' colhl';
      }
      h += `<button type="button" class="${cls}" data-a="${c}" data-b="${r}"${extra} aria-label="${c} per ${r}">${r * c}</button>`;
    }
  }
  h += `</div><p class="legend">In alto la <b class="fa">tabellina</b>, a sinistra <b class="fb">quante volte</b>. Tocca un quadretto!</p></div>`;
  viz.innerHTML = h;
}

viz.addEventListener('click', (e) => {
  if (S.mode !== 'tabella') return;
  const t = e.target.closest('[data-a],[data-b]');
  if (!t) return;
  select(+(t.dataset.a || S.a), +(t.dataset.b || S.b));
});

/* ---------------- Addizione ripetuta ---------------- */

function renderSum() {
  const { a, b } = S;
  let h = '';
  for (let i = 0; i < b; i++) {
    if (i > 0) h += `<span class="plus s-item" data-g="${i}">+</span>`;
    h += `<span class="term s-item" data-g="${i}" style="--c:${col(i)}"><span>${a}</span><small>${(i + 1) * a}</small></span>`;
  }
  h += `<span class="eqfin s-item" data-g="${b - 1}">= <b>${a * b}</b></span>`;
  $('sum').innerHTML = h;
}

/* ---------------- Lista della tabellina ---------------- */

function renderList() {
  const { a, b } = S;
  $('listA').textContent = a;
  let h = '';
  for (let k = 1; k <= 10; k++) {
    h += `<li><button type="button" class="${k === b ? 'cur' : ''}" data-k="${k}">
      <span class="fa">${a}</span> × <span class="fb">${k}</span> = <span class="r">${a * k}</span></button></li>`;
  }
  $('tlist').innerHTML = h;
}

$('tlist').addEventListener('click', (e) => {
  const t = e.target.closest('[data-k]');
  if (t) select(S.a, +t.dataset.k);
});

/* ---------------- Passi e animazione ---------------- */

function explainText() {
  const { a, b, step } = S;
  const done = step >= b;
  let main;
  switch (S.mode) {
    case 'gruppi':
      main = `${b} ${plural(b, 'gruppo', 'gruppi')} da ${a} ${S.emoji}`;
      break;
    case 'righe':
      main = S.rotated
        ? `Ho girato il rettangolo! Ora sono ${a} ${plural(a, 'riga', 'righe')} da ${b}.<br>I pallini sono sempre ${a * b}: <b>${a} × ${b} = ${b} × ${a}</b>`
        : `${b} ${plural(b, 'riga', 'righe')} da ${a} ${plural(a, 'pallino', 'pallini')}`;
      break;
    case 'salti':
      main = `La rana fa ${b} ${plural(b, 'salto', 'salti')} da ${a}`;
      break;
    case 'tabella':
      main = `Il rettangolo ha ${b} ${plural(b, 'riga', 'righe')} da ${a} ${plural(a, 'quadretto', 'quadretti')}`;
      break;
  }
  let count;
  if (step === 0) count = 'Premi «Un passo» per contare!';
  else {
    const nums = Array.from({ length: Math.min(step, b) }, (_, i) => (i + 1) * a).join(', ');
    count = `Contiamo: ${nums}${done ? ` … in tutto <b>${a * b}</b>! 🎉` : ' …'}`;
  }
  if (S.mode === 'righe' && S.rotated) return `<strong>${main}</strong>`;
  return `<strong>${main}</strong><br><span class="count">${count}</span>`;
}

function applyStep() {
  const { a, b, step } = S;
  const done = step >= b;

  document.querySelectorAll('[data-g]').forEach((el) => el.classList.toggle('on', +el.dataset.g < step));

  const res = $('res');
  const wasDone = res.classList.contains('done');
  res.textContent = done ? a * b : '?';
  res.classList.toggle('done', done);
  if (done && !wasDone) { res.style.animation = 'none'; void res.offsetWidth; res.style.animation = ''; }

  $('explain').innerHTML = explainText();
  $('btnStep').textContent = done ? '↺ Da capo' : '▶ Un passo';

  // La rana salta sulla linea dei numeri
  const frog = $('frog');
  if (frog && nlX) {
    frog.style.transform = `translate(${nlX(Math.min(step, b) * a)}px, 0px)`;
    if (step === S.lastStep + 1 && !reduceMotion) {
      const t = frog.querySelector('text');
      t.classList.remove('hop');
      void t.getBoundingClientRect();
      t.classList.add('hop');
    }
  }
  S.lastStep = step;
}

function stop() {
  if (S.timer) clearTimeout(S.timer);
  S.timer = null;
}

function play() {
  stop();
  S.step = 0;
  applyStep();
  if (reduceMotion) { showAll(); return; }
  const tick = () => {
    S.step++;
    applyStep();
    S.timer = S.step < S.b ? setTimeout(tick, 900) : null;
  };
  S.timer = setTimeout(tick, 500);
}

function stepOnce() {
  stop();
  if (S.step >= S.b) {
    S.step = 0;
    if (S.rotated) toggleRotate();
  } else {
    S.step++;
  }
  applyStep();
}

function showAll() {
  stop();
  S.step = S.b;
  applyStep();
}

function toggleRotate() {
  if (S.step < S.b) showAll();
  S.rotated = !S.rotated;
  const arr = $('arr');
  if (arr) arr.classList.toggle('rot', S.rotated);
  updateCaptions();
  applyStep();
}

/* ---------------- Voce ---------------- */

function speak() {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(`${S.a} per ${S.b}, fa ${S.a * S.b}`);
  u.lang = 'it-IT';
  u.rate = 0.9;
  const voice = speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith('it'));
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}

/* ---------------- Avvio ---------------- */

buildPickers();
buildTabs();
buildEmojis();
updateEmojiPicker();

$('btnStep').addEventListener('click', stepOnce);
$('btnPlay').addEventListener('click', () => { if (S.rotated) { S.rotated = false; $('arr')?.classList.remove('rot'); updateCaptions(); } play(); });
$('btnAll').addEventListener('click', showAll);
$('btnRotate').addEventListener('click', toggleRotate);
if ('speechSynthesis' in window) $('speak').addEventListener('click', speak);
else $('speak').hidden = true;

let resizeT;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    if (S.mode === 'righe') { renderRighe(); applyStep(); }
  }, 150);
});

// Permette link diretti, es. index.html?a=4&b=3&modo=salti
const params = new URLSearchParams(location.search);
const clamp = (v, d) => (Number.isInteger(+v) && +v >= 1 && +v <= 10 ? +v : d);
S.a = clamp(params.get('a'), S.a);
S.b = clamp(params.get('b'), S.b);
if (MODES.some((m) => m.id === params.get('modo'))) S.mode = params.get('modo');

refresh(true);
