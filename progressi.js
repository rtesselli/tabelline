'use strict';

const $ = (id) => document.getElementById(id);
const LEVEL_TEXT = { nuova: 'non l\'hai ancora incontrata', ripassa: 'da ripassare', quasi: 'quasi fatta', imparata: 'imparata! 🌟' };

function render() {
  const stats = loadStats();

  // Mappa: tavola pitagorica 1–10 colorata (3×7 e 7×3 hanno lo stesso colore)
  let h = '<div class="pc ph corner" aria-hidden="true">×</div>';
  for (let c = 1; c <= 10; c++) h += `<div class="pc ph">${c}</div>`;
  for (let r = 1; r <= 10; r++) {
    h += `<div class="pc ph">${r}</div>`;
    for (let c = 1; c <= 10; c++) {
      const lvl = factLevel(stats[factKey(r, c)]);
      h += `<button type="button" class="pc lv-${lvl}" data-a="${r}" data-b="${c}" aria-label="${r} per ${c}: ${LEVEL_TEXT[lvl]}">${r * c}</button>`;
    }
  }
  $('map').innerHTML = h;

  // Riepilogo e barre per tabellina (contando ogni moltiplicazione una volta sola)
  let learned = 0;
  for (let a = 1; a <= 10; a++) for (let b = a; b <= 10; b++) if (factLevel(stats[factKey(a, b)]) === 'imparata') learned++;
  $('summary').textContent = learned
    ? `Hai imparato ${learned} moltiplicazioni su 55! ${learned === 55 ? '🏆 Le sai tutte!' : 'Continua così! 💪'}`
    : 'Gioca agli esercizi e guarda la mappa colorarsi!';

  let bars = '';
  for (let t = 1; t <= 10; t++) {
    let n = 0;
    for (let k = 1; k <= 10; k++) if (factLevel(stats[factKey(t, k)]) === 'imparata') n++;
    bars += `<div class="bar-row"><span class="bar-lbl">del <b class="fa">${t}</b></span>
      <div class="bar"><div style="width:${n * 10}%"></div></div><span class="bar-n">${n}/10${n === 10 ? ' ⭐' : ''}</span></div>`;
  }
  $('bars').innerHTML = bars;

  // Album dei trofei
  const trophies = loadTrophies();
  const records = Store.get('records', {});
  let al = '';
  for (const g of GAMES) {
    const got = trophies[g.id] || {};
    al += `<div class="album-row"><div class="album-game">${g.icon} ${g.name}${records[g.id] ? `<small>🔥 Record: ${records[g.id]} di fila</small>` : ''}</div><div class="album-cups">`;
    for (const t of TIERS) {
      const n = got[t.id] || 0;
      al += `<div class="cup${n ? '' : ' none'}" title="${t.name}">${trophySVG(n ? t : null, 54)}<span>${n ? '×' + n : t.name}</span></div>`;
    }
    al += '</div></div>';
  }
  $('album').innerHTML = al;
}

$('map').addEventListener('click', (e) => {
  const t = e.target.closest('[data-a]');
  if (!t) return;
  const a = +t.dataset.a, b = +t.dataset.b;
  const f = loadStats()[factKey(a, b)];
  const lvl = factLevel(f);
  $('detail').innerHTML = `<b>${a} × ${b} = ${a * b}</b>: ${LEVEL_TEXT[lvl]}` +
    (f ? `<br><small>✓ ${f.ok} giuste · ✗ ${f.ko} sbagliate</small>` : '');
});

$('reset').addEventListener('click', () => {
  if (!confirm('Vuoi davvero cancellare tutti i progressi e i trofei?')) return;
  Store.remove('stats');
  Store.remove('trophies');
  Store.remove('records');
  render();
  $('detail').textContent = 'Progressi cancellati.';
});

render();
