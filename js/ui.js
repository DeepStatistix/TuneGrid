/* Presentation only: theme, opening screen, design gallery and picture tiles.
 * The native selects stay as the source of truth, so app.js is unaffected. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fire = () => $('form').dispatchEvent(new Event('input', { bubbles: true }));

  // ---------- theme ----------
  const root = document.documentElement;
  function setTheme(t) {
    root.dataset.theme = t;
    $('theme').textContent = t === 'dark' ? '☀ Light' : '☾ Dark';
    try { localStorage.setItem('theme', t); } catch (e) { /* storage can be blocked */ }
  }
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) { /* ignore */ }
  setTheme(saved === 'light' ? 'light' : 'dark');
  $('theme').onclick = () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');

  // ---------- picture tiles ----------
  const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const TILES = {
    setting: [
      ['field', 'Field', icon('M3 20h18M5 20l3-7M12 20v-7M19 20l-3-7M12 13V8M12 10c0-3-2-4-5-4 0 3 2 4 5 4M12 9c0-3 2-5 5-5 0 3-2 5-5 5')],
      ['greenhouse', 'Greenhouse', icon('M3 21V10l9-7 9 7v11zM3 10h18M12 3v18M8 21v-6h8v6')],
      ['lab', 'Laboratory', icon('M9 3h6M10 3v6L5 19a1.5 1.5 0 0 0 1.4 2h11.2A1.5 1.5 0 0 0 19 19l-5-10V3M8 15h8')],
      ['livestock', 'Livestock', icon('M3 11q0-3 4-3h8q0-4 3-4l3 3q1 2-2 3-1 5-4 6v4M7 15v5M3 11q0 4 4 4h6')],
      ['breeding', 'Breeding', icon('M12 21V11M12 14c-4 0-6-2-6-5 4 0 6 2 6 5M12 12c4 0 6-2 6-5-4 0-6 2-6 5M9 4l3-2 3 2-3 3z')]
    ],
    gradient: [
      ['none', 'All alike', '<span class="swatch flat"></span>'],
      ['x', 'West → East', '<span class="swatch gx">→</span>'],
      ['y', 'North → South', '<span class="swatch gy">↓</span>'],
      ['both', 'Both ways', '<span class="swatch both">↘</span>']
    ],
    hard: [['-1', 'Neither'], ['0', ''], ['1', ''], ['2', 'Both, crossing']]
  };
  for (const [id, list] of Object.entries(TILES)) {
    const select = $(id);
    const box = document.createElement('div');
    box.className = `tiles tiles-${id}`;
    box.innerHTML = list.map(([v, label, art]) => `<button type="button" data-v="${v}">${art || ''}<span>${label}</span></button>`).join('');
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      e.preventDefault();
      select.value = b.dataset.v;
      fire();
    });
    select.classList.add('native');
    select.tabIndex = -1;
    select.after(box);
  }

  // replication stepper
  const reps = $('reps');
  const stepper = document.createElement('div');
  stepper.className = 'stepper';
  reps.before(stepper);
  for (const [text, step] of [['−', -1], [null, 0], ['+', 1]]) {
    if (!step) { stepper.append(reps); continue; }
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('aria-label', step > 0 ? 'More replications' : 'Fewer replications');
    b.onclick = e => {
      e.preventDefault();
      reps.value = Math.min(10, Math.max(2, (Number(reps.value) || 2) + step));
      fire();
    };
    stepper.append(b);
  }

  function sync() {
    document.body.dataset.setting = $('setting').value;
    const hard = document.querySelectorAll('.tiles-hard button span');
    hard[1].textContent = $('f1name').value.trim() || 'First factor';
    hard[2].textContent = $('f2name').value.trim() || 'Second factor';
    for (const id of Object.keys(TILES)) {
      document.querySelectorAll(`.tiles-${id} button`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === $(id).value)));
    }
  }
  $('form').addEventListener('input', sync);
  sync();

  // ---------- small drawings ----------
  const lv = (p, n) => Array.from({ length: n }, (_, i) => p + (i + 1));
  const factor = (name, p, n) => ({ name, levels: lv(p, n) });
  const colour = (spec, p) => (spec.checks !== undefined && p.a >= spec.checks ? '#8d99ad' : `var(--s${(p.a % 8) + 1})`);
  const shade = (spec, p) => (spec.factors[1] ? 0.35 + 0.65 * (p.b / Math.max(1, spec.factors[1].levels.length - 1)) : 0.9);

  /* Coloured squares only: hue is the first factor, strength the second. */
  function mini(spec, seed, size, dir) {
    const lay = DOE.makeLayout(spec, seed, dir);
    const gap = ['RBD', 'SPLIT_RBD', 'STRIP', 'SSPLIT', 'AUG', 'ALPHA'].includes(spec.type) ? 7 : 0;
    const gx = lay.blockDir === 'columns' ? gap : 0, gy = gap - gx;
    const span = lay.span || 1;
    const x = p => p.col * size + Math.floor(p.col / span) * gx, y = p => p.row * size + Math.floor(p.row / span) * gy;
    const W = lay.cols * size + (Math.ceil(lay.cols / span) - 1) * gx, H = lay.rows * size + (Math.ceil(lay.rows / span) - 1) * gy;
    let out = `<svg viewBox="-3 -3 ${W + 6} ${H + 6}" role="img" aria-label="Example layout">`;
    for (const p of lay.plots) out += `<rect class="cell" x="${x(p) + 1}" y="${y(p) + 1}" width="${size - 2}" height="${size - 2}" rx="${size / 5}" style="fill:${colour(spec, p)};fill-opacity:${shade(spec, p)}"/>`;
    const mains = new Map();
    lay.plots.forEach(p => { if (p.main !== null) { if (!mains.has(p.main)) mains.set(p.main, []); mains.get(p.main).push(p); } });
    for (const g of mains.values()) {
      const x0 = Math.min(...g.map(x)), y0 = Math.min(...g.map(y));
      out += `<rect class="main" x="${x0}" y="${y0}" width="${Math.max(...g.map(x)) + size - x0}" height="${Math.max(...g.map(y)) + size - y0}" rx="4"/>`;
    }
    return out + '</svg>';
  }

  // ---------- gallery ----------
  const GALLERY = [
    { key: 'CRD', title: 'Completely randomised', when: 'Units are all alike, as in a well-controlled lab.', block: 'No blocking',
      spec: { type: 'CRD', factors: [factor('Treatment', 'T', 4)], r: 4, gradient: 'none' } },
    { key: 'RBD', title: 'Randomised block', when: 'One source of variation, such as a slope or a light side.', block: 'Blocks one way',
      spec: { type: 'RBD', factors: [factor('Treatment', 'T', 5)], r: 4, gradient: 'x' } },
    { key: 'LSD', title: 'Latin square', when: 'Variation runs in two directions.', block: 'Blocks rows and columns',
      spec: { type: 'LSD', factors: [factor('Treatment', 'T', 5)], r: 5, gradient: 'both' } },
    { key: 'FACT', dir: 'rows', title: 'Factorial', when: 'Two factors, and you want to know whether they interact.', block: 'Hue = A, strength = B',
      spec: { type: 'RBD', factors: [factor('Nitrogen', 'N', 3), factor('Variety', 'V', 3)], r: 3, gradient: 'x' } },
    { key: 'SPLIT', dir: 'rows', title: 'Split plot', when: 'One factor needs large areas, such as irrigation or tillage.', block: 'Two error terms',
      spec: { type: 'SPLIT_RBD', factors: [factor('Irrigation', 'I', 3), factor('Variety', 'V', 3)], r: 3, gradient: 'x' } },
    { key: 'CROSS', title: 'Change-over', when: 'Animals take each treatment in turn, as in digestibility or milk trials.', block: 'Animals and periods',
      spec: { type: 'CROSS', factors: [factor('Feed', 'D', 4)], r: 8, gradient: 'y', livestock: { unit: 'animal' } } },
    { key: 'AUG', title: 'Augmented block', when: 'Many new lines, one plot each, with checks repeated in every block.', block: 'Colour = checks',
      spec: { type: 'AUG', factors: [{ name: 'Entry', levels: ['C1', 'C2', 'C3'].concat(lv('L', 24)) }], r: 1, checks: 3, blocks: 7, gradient: 'x' }, dir: 'rows' },
    { key: 'ALPHA', title: 'Alpha-lattice', when: 'Many entries with replication, too many for one uniform block.', block: 'Small blocks',
      spec: DOE.recommendBreeding({ lines: 22, checks: ['C1', 'C2'], replicated: true, blockSize: 4, r: 2, gradient: 'x' }).spec, dir: 'columns' },
    { key: 'STRIP', title: 'Strip plot', when: 'Both factors need large areas, applied in strips that cross.', block: 'Three error terms',
      spec: { type: 'STRIP', factors: [factor('Irrigation', 'I', 3), factor('Tillage', 'T', 3)], r: 4, gradient: 'x' } },
    { key: 'SSPLIT', title: 'Split-split plot', when: 'Three factors needing three sizes of unit.', block: 'Three error terms',
      spec: { type: 'SSPLIT', factors: [factor('Irrigation', 'I', 3), factor('Variety', 'V', 3), factor('Nitrogen', 'N', 3)], r: 3, gradient: 'x' } }
  ];
  $('gallery').innerHTML = GALLERY.map((g, i) => {
    const err = DOE.anovaSkeleton(g.spec).filter(r => r.isError).map(r => r.df).join(' / ');
    return `<article data-i="${i}"><div class="art">${mini(g.spec, 11 + i, 22, g.dir)}</div><h4>${g.title}</h4><p>${g.when}</p>` +
      `<ul><li>${g.block}</li><li>error df ${err}</li></ul><button type="button">Try this design →</button></article>`;
  }).join('');

  document.querySelectorAll('#gallery article').forEach(card => {
    const i = Number(card.dataset.i), g = GALLERY[i];
    let seed = 100 + i, timer = null;
    const draw = () => { card.querySelector('.art').innerHTML = mini(g.spec, ++seed, 22, g.dir); };
    card.addEventListener('mouseenter', () => { draw(); if (!still) timer = setInterval(draw, 900); });
    card.addEventListener('mouseleave', () => clearInterval(timer));
    card.querySelector('button').onclick = () => {
      const f = g.spec.factors;
      if (g.key === 'CROSS') {
        $('setting').value = 'livestock';
        $('lsRepeat').value = 'yes';
        $('lsAnimals').value = g.spec.r;
      } else if (g.key === 'AUG' || g.key === 'ALPHA') {
        $('setting').value = 'breeding';
        $('brSeed').value = g.key === 'ALPHA' ? 'yes' : 'no';
        $('brLines').value = g.key === 'ALPHA' ? 22 : 30;
        $('brChecks').value = g.key === 'ALPHA' ? 'C1, C2' : 'C1, C2, C3';
        $('brSize').value = 4;
        $('brBlocks').value = 7;
        $('reps').value = 2;
        $('gradient').value = 'x';
      } else {
        $('setting').value = 'field';
      }
      if (g.key !== 'AUG' && g.key !== 'ALPHA') {
        $('f1name').value = f[0].name;
        $('f1levels').value = f[0].levels.join(', ');
        $('two').checked = f.length === 2;
        if (f[1]) { $('f2name').value = f[1].name; $('f2levels').value = f[1].levels.join(', '); }
        $('three').checked = f.length === 3;
        if (f[2]) { $('two').checked = true; $('f3name').value = f[2].name; $('f3levels').value = f[2].levels.join(', '); }
        $('hard').value = g.key === 'SPLIT' ? '0' : g.key === 'STRIP' ? '2' : '-1';
        $('gradient').value = g.spec.gradient;
        $('reps').value = g.key === 'CROSS' ? 4 : g.spec.r;
      }
      fire();
      DOEView.showTab('describe');
      window.scrollTo(0, 0);
    };
  });

  // ---------- opening animation ----------
  const hero = { type: 'SPLIT_RBD', factors: [factor('A', 'a', 4), factor('B', 'b', 3)], r: 4, gradient: 'y' };
  let seed = 7;
  const drawHero = () => { $('mosaic').innerHTML = mini(hero, ++seed, 26); };
  drawHero();
  if (!still) setInterval(() => { if ($('explore').classList.contains('on') && !document.hidden) drawHero(); }, 2600);

  $('start').onclick = () => DOEView.showTab('describe');
  $('audit').onclick = () => DOEView.showTab('check');
})();
