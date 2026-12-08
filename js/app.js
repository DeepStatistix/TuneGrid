(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const SETTINGS = {
    field: { unit: 'plot', hint: 'For example soil fertility, slope, moisture, shade.' },
    greenhouse: { unit: 'pot', hint: 'For example light from one side, heater or fan position.' },
    lab: { unit: 'unit', hint: 'For example shelf temperature, position in an incubator, run order.' }
  };

  const state = { rec: null, layout: null, edited: false, seed: 2026 };
  const unit = () => SETTINGS[$('setting').value].unit;
  const msg = (level, text) => `<div class="msg ${level}">${{ error: '✖ ', warn: '▲ ', good: '✔ ' }[level] || ''}${esc(text)}</div>`;
  const splitList = s => s.split(',').map(x => x.trim()).filter(Boolean);

  function answers() {
    const factors = [{ name: $('f1name').value.trim() || 'Factor A', levels: splitList($('f1levels').value) }];
    if ($('two').checked) factors.push({ name: $('f2name').value.trim() || 'Factor B', levels: splitList($('f2levels').value) });
    return { factors, gradient: $('gradient').value, hard: Number($('hard').value), r: Number($('reps').value) };
  }

  // ---------- tab 1 ----------
  function update() {
    const s = SETTINGS[$('setting').value];
    document.querySelectorAll('.unit').forEach(e => { e.textContent = s.unit; });
    $('gradhint').textContent = s.hint;
    $('second').style.display = $('two').checked ? '' : 'none';
    state.rec = DOE.recommend(answers());
    state.edited = false;
    const rec = state.rec;
    if (!rec.ok) {
      state.layout = null;
      $('advice').innerHTML = msg('error', rec.message);
    } else {
      state.layout = DOE.makeLayout(rec.spec, state.seed);
      $('advice').innerHTML = `<h2>Use: ${esc(DOE.designTitle(rec.spec))}</h2><ul>${rec.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` +
        rec.warnings.map(w => msg('warn', w)).join('') +
        `<h3>ANOVA you will get</h3>${skeletonTable(rec.spec)}`;
    }
    $('results').innerHTML = '';
    $('scenario').innerHTML = rec.ok ? DOE.scenarios(rec.spec).map(x => `<option value="${x.id}">${esc(x.title)}</option>`).join('') : '';
    $('run').disabled = !rec.ok;
    renderLayout();
    renderKit();
  }

  function skeletonTable(spec) {
    const rows = DOE.anovaSkeleton(spec);
    const against = Object.fromEntries(rows.map(r => [r.key, r.source]));
    return `<table><tr><th>Source</th><th>df</th><th>Tested against</th></tr>` +
      rows.map(r => `<tr><td>${esc(r.source)}</td><td>${r.df}</td><td>${r.error ? esc(against[r.error]) : ''}</td></tr>`).join('') + '</table>';
  }

  // ---------- drawing ----------
  let drawings = 0;
  /* Returns an SVG string of the layout. */
  function fieldSVG(spec, layout, opt) {
    const o = Object.assign({ bad: new Set(), gradient: 'none', drag: false }, opt);
    const split = spec.type.startsWith('SPLIT');
    const uid = ++drawings; // gradient ids must be unique across drawings on the page
    const blocked = spec.type === 'RBD' || spec.type === 'SPLIT_RBD';
    const cw = Math.max(64, Math.min(130, 12 + 8 * Math.max(...layout.plots.map(p => DOE.label(spec, p).length))));
    const ch = 46, gap = !blocked ? 3 : layout.blockDir === 'rows' ? 28 : 16, left = 46, top = 60;
    const colsAreBlocks = layout.blockDir === 'columns';
    const x = c => left + c * cw + (blocked && colsAreBlocks ? c * gap : 0);
    const y = r => top + r * ch + (blocked && !colsAreBlocks ? r * gap : 0);
    const W = x(layout.cols - 1) + cw + 16, H = y(layout.rows - 1) + ch + 16;
    const colour = a => (spec.factors[0].levels.length <= 8 ? `var(--s${a + 1})` : 'var(--edge)');
    let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Field layout">`;

    // gradient strips
    const gx = o.gradient === 'x' || o.gradient === 'both', gy = o.gradient === 'y' || o.gradient === 'both';
    out += `<defs><linearGradient id="gx${uid}" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#8a5a1e" stop-opacity="0.1"/><stop offset="1" stop-color="#8a5a1e" stop-opacity="0.95"/></linearGradient>` +
      `<linearGradient id="gy${uid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8a5a1e" stop-opacity="0.1"/><stop offset="1" stop-color="#8a5a1e" stop-opacity="0.95"/></linearGradient></defs>`;
    if (gx) out += `<rect x="${left}" y="22" width="${W - left - 16}" height="9" fill="url(#gx${uid})"/><text x="${left}" y="15" font-size="12">gradient changes this way →</text>`;
    if (gy) out += `<rect x="18" y="${top}" width="9" height="${H - top - 16}" fill="url(#gy${uid})"/><text transform="translate(12 ${top}) rotate(90)" font-size="12">gradient →</text>`;

    for (const p of layout.plots) {
      const bad = o.bad.has(p.id);
      out += `<g class="${o.drag ? 'plot' : ''}" data-id="${p.id}"><title>${esc(`${unit()} ${p.id}: ${DOE.label(spec, p)}${p.block !== null && p.block !== undefined ? `, block ${p.block + 1}` : ''}`)}</title>` +
        `<rect x="${x(p.col) + 1}" y="${y(p.row) + 1}" width="${cw - 2}" height="${ch - 2}" rx="4" fill="${colour(p.a)}" fill-opacity="0.22" stroke="${bad ? 'var(--bad)' : colour(p.a)}" stroke-width="${bad ? 3 : 1}"/>` +
        `<text x="${x(p.col) + 6}" y="${y(p.row) + 14}" font-size="10" opacity="0.65">${p.id}</text>` +
        `<text x="${x(p.col) + cw / 2}" y="${y(p.row) + 31}" font-size="13" text-anchor="middle">${esc(DOE.label(spec, p))}</text></g>`;
    }

    // outlines: main plots, then blocks
    const outline = (key, pad, width, stroke, name) => {
      const groups = new Map();
      for (const p of layout.plots) {
        const k = p[key];
        if (k === null || k === undefined) continue;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(p);
      }
      for (const [k, g] of groups) {
        const x0 = Math.min(...g.map(p => x(p.col))) - pad, y0 = Math.min(...g.map(p => y(p.row))) - pad;
        const x1 = Math.max(...g.map(p => x(p.col))) + cw + pad, y1 = Math.max(...g.map(p => y(p.row))) + ch + pad;
        out += `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="5" fill="none" stroke="${stroke}" stroke-width="${width}" pointer-events="none"/>`;
        if (name) out += `<text x="${x0 + 2}" y="${y0 - 3}" font-size="11" font-weight="600">${name} ${k + 1}</text>`;
      }
    };
    if (split) outline('main', 0, 2.5, 'var(--ink)');
    if (blocked) outline('block', 6, 1.5, o.blocksWrong ? 'var(--bad)' : 'var(--ink2)', 'Block');
    return out + '</svg>';
  }

  // ---------- tab 2 ----------
  function renderLayout() {
    const rec = state.rec;
    const ok = rec && rec.ok;
    $('rerandom').disabled = !ok;
    $('rotate').disabled = !ok || !(rec.spec.type === 'RBD' || rec.spec.type === 'SPLIT_RBD');
    if (!ok) { $('field').innerHTML = ''; $('verdict').innerHTML = msg('error', 'Finish step 1 first.'); return; }
    const spec = rec.spec, lay = state.layout;
    const { na, nb } = DOE.dims(spec);
    const issues = DOE.checkLayout(lay.plots, spec.type, lay.blockDir, na, nb, spec.factors.map(f => f.name));
    const wrongDir = (spec.type === 'RBD' || spec.type === 'SPLIT_RBD') && lay.blockDir !== DOE.correctBlockDir(spec.gradient);
    if (wrongDir) issues.unshift({ level: 'error', cells: [], text: `The blocks run along the gradient. Each block now contains both ends of it, so ${unit()}s inside a block are not alike and blocking removes nothing. Place blocks across the gradient.` });
    const bad = new Set(issues.flatMap(i => i.cells));
    $('verdict').innerHTML = issues.length
      ? issues.slice(0, 6).map(i => msg(i.level, i.text)).join('')
      : msg('good', `This layout satisfies the rules of a ${DOE.designTitle(spec)}.${state.edited ? ' You have edited it by hand, so it is no longer the random allocation: use “New randomisation” before using it.' : ''}`);
    $('field').innerHTML = fieldSVG(spec, lay, { bad, gradient: spec.gradient, drag: true, blocksWrong: wrongDir });
  }

  let dragFrom = null;
  const plotAt = e => { const g = e.target.closest && e.target.closest('g[data-id]'); return g ? Number(g.dataset.id) : null; };
  $('field').addEventListener('pointerdown', e => { dragFrom = plotAt(e); if (dragFrom) e.preventDefault(); });
  $('field').addEventListener('pointerup', e => {
    // touch pointers stay captured on the start element, so look up what is under the finger
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const g = el && el.closest('g[data-id]');
    const to = g ? Number(g.dataset.id) : null;
    if (dragFrom && to && to !== dragFrom) {
      const p = state.layout.plots.find(q => q.id === dragFrom), q = state.layout.plots.find(s => s.id === to);
      [p.a, p.b, q.a, q.b] = [q.a, q.b, p.a, p.b];
      state.edited = true;
      renderLayout();
      renderKit();
    }
    dragFrom = null;
  });

  function newSeed(seed) {
    state.seed = seed;
    $('seed').value = seed;
    const dir = state.layout && state.layout.blockDir;
    state.layout = DOE.makeLayout(state.rec.spec, seed, dir);
    state.edited = false;
    renderLayout();
    renderKit();
  }
  $('rerandom').onclick = () => newSeed(1 + Math.floor(Math.random() * 99999));
  $('seed').onchange = () => newSeed(Math.max(1, Math.floor(Number($('seed').value)) || 1));
  $('rotate').onclick = () => {
    state.layout = DOE.makeLayout(state.rec.spec, state.seed, state.layout.blockDir === 'columns' ? 'rows' : 'columns');
    state.edited = false;
    renderLayout();
    renderKit();
  };

  // ---------- tab 3 ----------
  const pct = v => `${(100 * v).toFixed(1)}%`;
  function bars(rows, a, b, wrongTitle, refLine) {
    return rows.map(r => [['Correct', r[a], 'var(--s1)'], [wrongTitle, r[b], 'var(--s2)']].map(([name, v, c], i) =>
      `<div class="row" title="${esc(`${r.name}, ${name}: ${pct(v)}`)}"><span>${i === 0 ? `<b>${esc(r.name)}</b>` : ''}</span><div class="track">${refLine ? '<div class="ref"></div>' : ''}<div class="fill" style="width:${100 * v}%;background:${c}"></div></div><span>${pct(v)}</span></div>`).join('')).join('<div style="height:8px"></div>');
  }

  function verdictText(rows) {
    return rows.map(r => {
      const notes = [];
      if (r.fpWrong > 0.075) notes.push(msg('error', `${r.name}: the wrong version reports a difference that does not exist ${pct(r.fpWrong)} of the time, against ${pct(r.fpRight)} when correct.`));
      else if (r.powRight - r.powWrong > 0.05) notes.push(msg('warn', `${r.name}: the wrong version misses a real effect more often (detected ${pct(r.powWrong)} against ${pct(r.powRight)}).`));
      else if (r.fpWrong < 0.025) notes.push(msg('warn', `${r.name}: the wrong version is too strict (false alarms ${pct(r.fpWrong)} instead of 5%).`));
      else notes.push(msg('', `${r.name}: little difference at these settings.`));
      return notes.join('');
    }).join('');
  }

  $('run').onclick = () => {
    $('results').innerHTML = '<p>Running…</p>';
    setTimeout(() => {
      const rows = DOE.simulate(state.rec.spec, $('scenario').value, {
        gradient: Number($('sgrad').value), mainSD: Number($('smain').value), effect: Number($('seffect').value), nsim: 5000
      });
      const legend = '<div><span class="key" style="background:var(--s1);margin-left:0"></span>Correct<span class="key" style="background:var(--s2)"></span>With the mistake</div>';
      $('results').innerHTML = verdictText(rows) +
        `<div class="chart"><h2>False alarms: “significant” when there is no effect (dashed line = 5%)</h2>${legend}${bars(rows, 'fpRight', 'fpWrong', 'With the mistake', true)}</div>` +
        `<div class="chart"><h2>Power: a real effect is detected</h2>${legend}${bars(rows, 'powRight', 'powWrong', 'With the mistake', false)}</div>` +
        '<p class="hint">5000 simulated experiments with a fixed random seed. A rate near 5% carries a simulation error of about ±0.6 percentage points.</p>';
    }, 30);
  };
  document.querySelectorAll('input[type=range]').forEach(r => {
    const show = () => { r.nextElementSibling.textContent = r.value; };
    r.addEventListener('input', () => { show(); $('results').innerHTML = ''; });
    show();
  });
  $('scenario').onchange = () => { $('results').innerHTML = ''; };

  // ---------- tab 4 ----------
  const EXAMPLE = 'N0:V1, N0:V3, N0:V2, N40:V2, N40:V1, N40:V3, N80:V3, N80:V1, N80:V2\n' +
    'N80:V2, N80:V3, N80:V1, N0:V3, N0:V1, N0:V2, N40:V1, N40:V2, N40:V3\n' +
    'N40:V3, N40:V2, N40:V1, N80:V1, N80:V2, N80:V3, N0:V2, N0:V3, N0:V1';
  function runCheck() {
    const g = DOE.parseGrid($('grid').value);
    if (!g.ok) { $('cverdict').innerHTML = msg('error', g.message); $('cfield').innerHTML = ''; return; }
    const claim = $('claim').value, dir = $('cdir').value;
    const na = g.factors[0].levels.length, nb = g.factors[1] ? g.factors[1].levels.length : 1;
    const issues = DOE.checkLayout(g.plots, claim, dir, na, nb);
    const hasError = issues.some(i => i.level === 'error');
    $('cverdict').innerHTML = (hasError ? '' : msg('good', 'No structural fault found for the design you named.')) +
      issues.slice(0, 8).map(i => msg(i.level, i.text)).join('') +
      '<p class="hint">A picture cannot show how treatments were allocated or applied. The design is defined by the randomisation you actually carried out.</p>';
    const blocked = claim === 'RBD' || claim === 'SPLIT_RBD';
    const plots = g.plots.map(p => Object.assign({}, p, { block: blocked ? (dir === 'columns' ? p.col : p.row) : null, main: null }));
    $('cfield').innerHTML = fieldSVG({ type: blocked ? 'RBD' : 'CRD', factors: g.factors }, { plots, blockDir: dir, rows: g.rows, cols: g.cols },
      { bad: new Set(issues.flatMap(i => i.cells)) });
  }
  $('docheck').onclick = runCheck;
  $('example').onclick = () => { $('grid').value = EXAMPLE; $('claim').value = 'RBD'; $('cdir').value = 'rows'; runCheck(); };

  // ---------- tab 5 ----------
  const wrongDirection = () => (state.rec.spec.type === 'RBD' || state.rec.spec.type === 'SPLIT_RBD') && state.layout.blockDir !== DOE.correctBlockDir(state.rec.spec.gradient);

  function renderKit() {
    const ok = state.rec && state.rec.ok && !state.edited && !wrongDirection();
    ['csv', 'svg', 'print'].forEach(id => { $(id).disabled = !ok; });
    if (!ok) {
      $('kitbody').innerHTML = msg('error', !state.rec || !state.rec.ok ? 'Finish step 1 first.'
        : 'The layout was edited by hand or the blocks are turned the wrong way. Fix it in step 2 (“Rotate blocks” or “New randomisation”).');
      return;
    }
    const spec = state.rec.spec, lay = state.layout;
    const labels = lay.plots.map(p => `<div><b>${esc(unit())} ${p.id}</b>${p.block !== null ? ` · block ${p.block + 1}` : ''}<br>${spec.factors.map((f, i) => `${esc(f.name)}: ${esc(f.levels[i ? p.b : p.a])}`).join('<br>')}</div>`).join('');
    $('kitbody').innerHTML = `<h2>${esc(DOE.designTitle(spec))}</h2><p class="hint">Seed ${state.seed}. Row 1 is the north edge and column 1 the west edge.</p>` +
      `<div class="card scroll">${fieldSVG(spec, lay, { gradient: spec.gradient })}</div>` +
      `<h3>Methods paragraph</h3><p class="card">${esc(DOE.methodsText(spec, state.seed, unit()))}</p>` +
      `<h3>ANOVA skeleton</h3>${skeletonTable(spec)}<h3>Labels</h3><div class="labels">${labels}</div>`;
  }

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  $('csv').onclick = () => {
    const spec = state.rec.spec;
    // quote every cell and neutralise values a spreadsheet would run as a formula
    const cell = v => { let s = String(v); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
    const head = [unit(), 'row', 'column', 'block', 'main_plot', ...spec.factors.map(f => f.name), 'response'];
    const body = state.layout.plots.map(p => [p.id, p.row + 1, p.col + 1, p.block === null ? '' : p.block + 1, p.main === null ? '' : p.main + 1,
      ...spec.factors.map((f, i) => f.levels[i ? p.b : p.a]), '']);
    download('data_sheet.csv', '﻿' + [head, ...body].map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv');
  };
  $('svg').onclick = () => {
    // a standalone file has no page styles, so write the colours into it
    const css = getComputedStyle(document.documentElement);
    const svg = fieldSVG(state.rec.spec, state.layout, { gradient: state.rec.spec.gradient })
      .replace(/var\((--[a-z0-9]+)\)/g, (m, v) => css.getPropertyValue(v).trim())
      .replace('<defs>', `<style>text{font-family:Segoe UI,sans-serif;fill:${css.getPropertyValue('--ink').trim()}}</style><rect width="100%" height="100%" fill="${css.getPropertyValue('--surface').trim()}"/><defs>`);
    download('field_plan.svg', svg, 'image/svg+xml');
  };
  $('print').onclick = () => window.print();

  // ---------- wiring ----------
  function showTab(name) {
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    document.querySelectorAll('section').forEach(s => s.classList.toggle('on', s.id === name));
  }
  document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
  $('form').addEventListener('input', update);
  update();

  // lets a tab be linked directly, for example index.html#cost
  const hash = location.hash.slice(1);
  if ($(hash) && $(hash).tagName === 'SECTION') {
    showTab(hash);
    if (hash === 'cost') $('run').click();
    if (hash === 'check') $('example').click();
  }
})();
