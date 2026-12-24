'use strict';

/* Funzioni condivise tra le pagine Esercizi e Progressi.
   Tutto viene salvato nel browser (localStorage): niente server, niente account. */

const Store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('tabelline.' + key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) {
      return fallback;
    }
  },
  set(key, value) {
    try { localStorage.setItem('tabelline.' + key, JSON.stringify(value)); } catch (e) { /* storage non disponibile */ }
  },
  remove(key) {
    try { localStorage.removeItem('tabelline.' + key); } catch (e) { /* storage non disponibile */ }
  },
};

const GAMES = [
  { id: 'lampo', icon: '⚡', name: 'Operazione lampo', desc: 'Scrivi il risultato della moltiplicazione.' },
  { id: 'griglia', icon: '🍎', name: 'Conta la griglia', desc: 'Quanti oggetti ci sono? Righe × colonne!' },
  { id: 'vf', icon: '✅', name: 'Vero o falso', desc: 'L\'operazione è giusta o sbagliata?' },
  { id: 'mancante', icon: '❓', name: 'Numero mancante', desc: 'Trova il numero che manca.' },
];

const TIERS = [
  { id: 'bronzo', min: 7, name: 'Bronzo', c1: '#e8a165', c2: '#a0522d' },
  { id: 'argento', min: 8, name: 'Argento', c1: '#f1f3f5', c2: '#909aa5' },
  { id: 'oro', min: 9, name: 'Oro', c1: '#ffe066', c2: '#e0a100' },
  // L'id resta 'platino' per non perdere i trofei già salvati nel browser
  { id: 'platino', min: 10, name: 'Arcobaleno', c1: '#ff6b6b', c2: '#7048e8',
    stops: ['#ff6b6b', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#748ffc', '#da77f2'] },
];

const tierFor = (score) => [...TIERS].reverse().find((t) => score >= t.min) || null;

/* ---------- Impostazioni ---------- */

const DEFAULT_SETTINGS = { tables: null, zero: false, speed: 'normale', audio: true, vanish: false };

function loadSettings() {
  return { ...DEFAULT_SETTINGS, ...Store.get('settings', {}) };
}
function saveSettings(s) { Store.set('settings', s); }

/* ---------- Statistiche per ogni moltiplicazione ----------
   3×7 e 7×3 sono la stessa moltiplicazione: la chiave usa prima il numero più piccolo. */

const factKey = (a, b) => (a <= b ? `${a}x${b}` : `${b}x${a}`);

function loadStats() { return Store.get('stats', {}); }

function recordAnswer(a, b, correct) {
  const stats = loadStats();
  const k = factKey(a, b);
  const f = stats[k] || { ok: 0, ko: 0, last: [] };
  if (correct) f.ok++; else f.ko++;
  f.last = [...f.last, correct ? 1 : 0].slice(-5);
  stats[k] = f;
  Store.set('stats', stats);
}

// 'nuova' | 'ripassa' | 'quasi' | 'imparata'
function factLevel(f) {
  if (!f || !f.last.length) return 'nuova';
  const l = f.last;
  if (l.length >= 3 && l.slice(-3).every(Boolean)) return 'imparata';
  if (!l[l.length - 1]) return 'ripassa';
  return 'quasi';
}

/* ---------- Trofei ---------- */

function loadTrophies() { return Store.get('trophies', {}); }

function addTrophy(game, tierId) {
  const t = loadTrophies();
  t[game] = t[game] || {};
  t[game][tierId] = (t[game][tierId] || 0) + 1;
  Store.set('trophies', t);
}

function trophySVG(tier, size = 140) {
  const c1 = tier ? tier.c1 : '#e9ecef';
  const c2 = tier ? tier.c2 : '#ced4da';
  const id = 'g' + Math.random().toString(36).slice(2, 8);
  const colors = tier && tier.stops ? tier.stops : [c1, c2];
  const stops = colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${c}"/>`).join('');
  const shine = tier && tier.id === 'platino'
    ? `<path d="M44 22 L50 34 L44 46" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9"/>
       <circle cx="78" cy="30" r="3" fill="#fff"/><circle cx="30" cy="62" r="2.5" fill="#fff"/>`
    : '';
  return `<svg class="trophy" width="${size}" height="${size}" viewBox="0 0 120 120" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
      ${stops}</linearGradient></defs>
    <path d="M30 22 H14 a4 4 0 0 0 -4 4 c0 18 10 28 24 30" fill="none" stroke="${c2}" stroke-width="7" stroke-linecap="round"/>
    <path d="M90 22 H106 a4 4 0 0 1 4 4 c0 18 -10 28 -24 30" fill="none" stroke="${c2}" stroke-width="7" stroke-linecap="round"/>
    <path d="M28 14 H92 V40 C92 62 78 76 60 76 C42 76 28 62 28 40 Z" fill="url(#${id})" stroke="${c2}" stroke-width="3"/>
    <rect x="53" y="76" width="14" height="16" fill="${c2}"/>
    <rect x="36" y="92" width="48" height="10" rx="3" fill="url(#${id})" stroke="${c2}" stroke-width="3"/>
    <rect x="30" y="102" width="60" height="10" rx="3" fill="${c2}"/>
    ${shine}
  </svg>`;
}

/* ---------- Voce ---------- */

const canSpeak = 'speechSynthesis' in window;

// Legge il testo e chiama onEnd quando ha finito (con un limite di sicurezza:
// alcuni browser non mandano sempre l'evento di fine).
function say(text, onEnd) {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(safety);
    if (onEnd) onEnd();
  };
  const safety = setTimeout(finish, 1500 + text.length * 90);
  if (!canSpeak) { finish(); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'it-IT';
  u.rate = 0.9;
  const voice = speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith('it'));
  if (voice) u.voice = voice;
  u.onend = finish;
  u.onerror = finish;
  speechSynthesis.speak(u);
}

function stopSpeaking() { if (canSpeak) speechSynthesis.cancel(); }
