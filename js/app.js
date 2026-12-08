(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const SETTINGS = {
    field: { unit: 'plot', hint: 'For example soil fertility, slope, moisture, shade.' },
    greenhouse: { unit: 'pot', hint: 'For example light from one side, heater or fan position.' },
    lab: { unit: 'unit', hint: 'For example shelf temperature, position in an incubator, run order.' }
  };

  const state = { rec: null, layout: null, edited: false, seed: 2026, cost: null, claimed: null };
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
      $('preview').innerHTML = '';
    } else {
      state.layout = DOE.makeLayout(rec.spec, state.seed);
      const { na, nb } = DOE.dims(rec.spec);
      const errors = DOE.anovaSkeleton(rec.spec).filter(r => r.isError);
      const tile = (v, k) => `<div><b>${v}</b><span>${k}</span></div>`;
      $('advice').innerHTML = `<p class="eyebrow">Recommended design</p><h2 class="design">${esc(DOE.designTitle(rec.spec))}</h2>` +
        `<div class="stats">${tile(na * nb, 'treatments')}${tile(rec.spec.r, 'replications')}${tile(na * nb * rec.spec.r, `${s.unit}s`)}${tile(errors.map(e => e.df).join(' / '), 'error df')}</div>` +
        `<ul class="why">${rec.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` +
        rec.warnings.map(w => msg('warn', w)).join('') +
        `<h3>ANOVA you will get</h3>${skeletonTable(rec.spec)}`;
      $('preview').classList.add('anim');
      $('preview').innerHTML = fieldSVG(rec.spec, state.layout, { gradient: rec.spec.gradient });
    }
    state.cost = null;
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
  let view = 'picture'; // 'picture' is the drawn scene, 'plan' the ink-saving version

  // Every unit gets the same plant or vessel, so the picture never suggests a result.
  const ART = {
    field: {
      ground: '#4f7a3a', unit: '#7a5233', word: 'field',
      symbol: '<path d="M0 8V-2M0 1C-1-5-6-7-10-6C-10-1-6 2 0 1M0-2C1-8 6-11 10-10C10-5 6-1 0-2" fill="#6fcf5a" stroke="#2f7d32" stroke-width="1.2" stroke-linejoin="round"/>',
      draw: (x, y, w, h, use) => {
        const rows = h > 80 ? 2 : 1, furrows = h > 80 ? 3 : 2;
        let o = '';
        for (let i = 1; i <= furrows; i++) o += `<path d="M${x + 5} ${y + (h > 80 ? i * 17 + 1 : i * 19)}H${x + w - 5}" stroke="#5c3b22" stroke-width="5" stroke-linecap="round" opacity="0.8"/>`;
        const n = Math.max(1, Math.floor((w - 16) / 22));
        for (let row = 0; row < rows; row++) for (let i = 0; i < n; i++) {
          o += use(x + (w - (n - 1) * 22) / 2 + i * 22, y + (rows === 2 ? 24 + row * 22 : h / 2 + 2), 0.85);
        }
        return o;
      }
    },
    greenhouse: {
      ground: '#2f4a4a', unit: '#b9c7c3', word: 'greenhouse',
      symbol: '<path d="M0 8V-6M0 0C-2-7-8-8-12-6C-11 0-5 2 0 0M0-5C2-12 8-13 12-11C11-5 5-3 0-5M0-6C-1-11 1-14 3-15C5-11 3-8 0-6" fill="#6fcf5a" stroke="#2f7d32" stroke-width="1.2" stroke-linejoin="round"/>',
      draw: (x, y, w, h, use) => {
        const c = x + w / 2;
        let o = '';
        for (let i = 12; i < w - 4; i += 14) o += `<path d="M${x + i} ${y + 4}V${y + h - 4}" stroke="#93a6a1" stroke-width="3" opacity="0.55"/>`;
        return o + use(c, y + 25, 1.35) +
          `<path d="M${c - 22} ${y + 36}H${c + 22}L${c + 16} ${y + 62}H${c - 16}Z" fill="#c4673a"/>` +
          `<rect x="${c - 24}" y="${y + 32}" width="48" height="7" rx="2" fill="#dd7f4c"/>`;
      }
    },
    lab: {
      ground: '#31405c', unit: '#dfe7f2', word: 'laboratory bench',
      symbol: '<path d="M-7-22H7M-5-22V-10L-17 8Q-19 13-13 13H13Q19 13 17 8L5-10V-22" fill="#ffffff" fill-opacity="0.65" stroke="#51627f" stroke-width="2" stroke-linejoin="round"/><path d="M-11-1H11L16 8Q17 11 13 11H-13Q-17 11-16 8Z" fill="#4fc3c9"/><circle cx="-4" cy="5" r="2" fill="#fff"/><circle cx="5" cy="2" r="1.4" fill="#fff"/>',
      draw: (x, y, w, h, use) => use(x + w / 2, y + 37, 1.25)
    }
  };
  const PLAN_ICONS = {
    field: 'M6 11V5M6 7C6 4 4 3 1 3c0 3 2 4 5 4M6 6c0-3 2-5 5-5 0 3-2 5-5 5',
    greenhouse: 'M2 4h8M3 4l1 7h4l1-7M6 4V1',
    lab: 'M4 1h4M5 1v4L2 10a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1L7 5V1'
  };

  /* Returns an SVG string of the layout. */
  function fieldSVG(spec, layout, opt) {
    const o = Object.assign({ bad: new Set(), gradient: 'none', drag: false, view }, opt);
    const pic = o.view === 'picture';
    const setting = $('setting').value, art = ART[setting];
    const split = spec.type.startsWith('SPLIT');
    const uid = ++drawings; // ids must be unique across drawings on the page
    const blocked = spec.type === 'RBD' || spec.type === 'SPLIT_RBD';
    const longest = Math.max(...layout.plots.map(p => DOE.label(spec, p).length));
    // tall arrangements get long, wide units so that the drawing is not a thin strip
    const wide = pic && layout.rows > layout.cols * 1.5;
    const tagW = Math.max(66, Math.min(140, 24 + 8 * longest));
    const cw = wide ? tagW + 100 : pic ? Math.max(92, Math.min(150, 26 + 8 * longest)) : Math.max(64, Math.min(130, 12 + 8 * longest));
    const ch = wide ? 62 : pic ? 92 : 46;
    const gap = !blocked ? (pic ? 8 : 3) : layout.blockDir === 'rows' ? 28 : pic ? 24 : 16;
    const plain = !blocked && pic ? 8 : 0; // path between units when there are no blocks
    const left = 52, top = 66;
    const colsAreBlocks = layout.blockDir === 'columns';
    const x = c => left + c * cw + (blocked && colsAreBlocks ? c * gap : c * plain);
    const y = r => top + r * ch + (blocked && !colsAreBlocks ? r * gap : r * plain);
    const W = x(layout.cols - 1) + cw + 24, H = y(layout.rows - 1) + ch + 24;
    const colour = a => (spec.factors[0].levels.length <= 8 ? `var(--s${a + 1})` : 'var(--edge)');
    const onGround = pic ? ' style="fill:#ffffff"' : '';
    const tint = pic ? '#ffd45c' : '#8a5a1e';
    let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="--w:${W}" role="img" aria-label="${art.word} layout">`;

    const ramp = (id, vertical, from, to) => `<linearGradient id="${id}${uid}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}"><stop offset="0" stop-color="${tint}" stop-opacity="${from}"/><stop offset="1" stop-color="${tint}" stop-opacity="${to}"/></linearGradient>`;
    out += `<defs>${ramp('gx', false, 0.1, 0.95)}${ramp('gy', true, 0.1, 0.95)}${ramp('wx', false, 0, 0.22)}${ramp('wy', true, 0, 0.22)}<g id="unit${uid}">${art.symbol}</g></defs>`;
    if (pic) out += `<rect width="${W}" height="${H}" rx="18" fill="${art.ground}"/>`;

    const gx = o.gradient === 'x' || o.gradient === 'both', gy = o.gradient === 'y' || o.gradient === 'both';
    if (gx) out += `<rect x="${left}" y="26" width="${W - left - 24}" height="9" rx="4" fill="url(#gx${uid})"/><text x="${left}" y="19" font-size="12"${onGround}>gradient changes this way →</text>`;
    if (gy) out += `<rect x="22" y="${top}" width="9" height="${H - top - 24}" rx="4" fill="url(#gy${uid})"/><text transform="translate(14 ${top}) rotate(90)" font-size="12"${onGround}>gradient →</text>`;

    const use = (ux, uy, k) => `<use href="#unit${uid}" transform="translate(${ux} ${uy}) scale(${k})"/>`;
    for (const p of layout.plots) {
      const bad = o.bad.has(p.id);
      const px = x(p.col), py = y(p.row), name = esc(DOE.label(spec, p));
      out += `<g class="${o.drag ? 'plot' : ''}" data-id="${p.id}" style="--d:${Math.min(600, p.id * 14)}ms"><title>${esc(`${unit()} ${p.id}: ${DOE.label(spec, p)}${p.block !== null && p.block !== undefined ? `, block ${p.block + 1}` : ''}`)}</title>`;
      if (pic) {
        const tag = wide ? { x: px + cw - tagW - 8, y: py + (ch - 22) / 2, w: tagW } : { x: px + 8, y: py + ch - 29, w: cw - 16 };
        const room = wide ? cw - tagW - 14 : cw;
        // pots and flasks are drawn for a square unit, so shrink them into a wide one
        const picture = !wide || setting === 'field' ? art.draw(px, py, room, ch, use)
          : `<g transform="translate(${px + room / 2} ${py + 4}) scale(0.82)">${art.draw(-room / 2, 0, room, 66, use)}</g>`;
        out += `<rect x="${px + 2}" y="${py + 2}" width="${cw - 4}" height="${ch - 4}" rx="9" fill="${art.unit}" stroke="${bad ? 'var(--bad)' : colour(p.a)}" stroke-width="${bad ? 6 : 3.5}"/>` +
          picture +
          `<rect x="${tag.x}" y="${tag.y}" width="${tag.w}" height="22" rx="6" fill="#ffffff"/>` +
          `<rect x="${tag.x + 3}" y="${tag.y + 5}" width="5" height="12" rx="2" fill="${colour(p.a)}"/>` +
          `<text x="${tag.x + tag.w / 2 + 4}" y="${tag.y + 15.5}" font-size="13" font-weight="700" text-anchor="middle" style="fill:#111a2b">${name}</text>` +
          `<circle cx="${px + 14}" cy="${py + 14}" r="9" fill="#111a2b" fill-opacity="0.72"/><text x="${px + 14}" y="${py + 17.5}" font-size="10" text-anchor="middle" style="fill:#ffffff">${p.id}</text>`;
      } else {
        out += `<rect x="${px + 1}" y="${py + 1}" width="${cw - 2}" height="${ch - 2}" rx="7" fill="${colour(p.a)}" fill-opacity="0.3" stroke="${bad ? 'var(--bad)' : colour(p.a)}" stroke-width="${bad ? 3 : 1}"/>` +
          `<text x="${px + 6}" y="${py + 14}" font-size="10" opacity="0.65">${p.id}</text>` +
          `<path transform="translate(${px + cw - 18} ${py + 5})" d="${PLAN_ICONS[setting]}" fill="none" stroke="var(--ink2)" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/>` +
          `<text x="${px + cw / 2}" y="${py + 31}" font-size="13" text-anchor="middle">${name}</text>`;
      }
      out += '</g>';
    }

    // a light wash over the units shows the direction of the gradient
    if (pic) for (const [on, id] of [[gx, 'wx'], [gy, 'wy']]) {
      if (on) out += `<rect x="${left}" y="${top}" width="${W - left - 24}" height="${H - top - 24}" fill="url(#${id}${uid})" pointer-events="none"/>`;
    }

    // outlines: main plots, then blocks
    const outline = (key, pad, width, stroke, name, dash) => {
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
        out += `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="10" fill="none" stroke="${stroke}" stroke-width="${width}"${dash ? ' stroke-dasharray="9 5"' : ''} pointer-events="none"/>`;
        if (name) out += `<text x="${x0 + 3}" y="${y0 - 4}" font-size="12" font-weight="700"${onGround}>${name} ${k + 1}</text>`;
      }
    };
    if (split) outline('main', 0, pic ? 3.5 : 2.5, pic ? '#ffffff' : 'var(--ink)');
    if (blocked) outline('block', 7, pic ? 2.5 : 1.5, o.blocksWrong ? 'var(--bad)' : pic ? '#f4ecd8' : 'var(--ink2)', 'Block', pic);
    return out + '</svg>';
  }

  // ---------- tab 2 ----------
  function renderLayout() {
    const rec = state.rec;
    const ok = rec && rec.ok;
    $('rerandom').disabled = !ok;
    $('rotate').disabled = !ok || !(rec.spec.type === 'RBD' || rec.spec.type === 'SPLIT_RBD');
    $('whatif').innerHTML = '';
    if (!ok) { $('field').innerHTML = ''; $('verdict').innerHTML = msg('error', 'Finish step 1 first.'); return; }
    const spec = rec.spec, lay = state.layout;
    const { na, nb } = DOE.dims(spec);
    const issues = DOE.checkLayout(lay.plots, spec.type, lay.blockDir, na, nb, spec.factors.map(f => f.name));
    const wrongDir = (spec.type === 'RBD' || spec.type === 'SPLIT_RBD') && lay.blockDir !== DOE.correctBlockDir(spec.gradient);
    if (wrongDir) issues.unshift({ level: 'error', cells: [], text: `The blocks run along the gradient. Each block now contains both ends of it, so ${unit()}s inside a block are not alike and blocking removes nothing. Place blocks across the gradient.` });
    const bad = new Set(issues.flatMap(i => i.cells));
    $('verdict').innerHTML = issues.length
      ? issues.slice(0, 6).map((i, k) => msg(i.level, i.text) + (wrongDir && k === 0 ? '<p><button class="primary" data-cost="wrongBlocks">What does this cost me?</button></p>' : '')).join('')
      : msg('good', `This layout satisfies the rules of a ${DOE.designTitle(spec)}.${state.edited ? ' You have edited it by hand, so it is no longer the random allocation: use “New randomisation” before using it.' : ''}`);
    $('field').classList.toggle('anim', !state.edited);
    $('field').innerHTML = fieldSVG(spec, lay, { bad, gradient: spec.gradient, drag: true, blocksWrong: wrongDir });
    $('whatif').innerHTML = '<span class="hint">Why do the rules matter? See what happens if:</span>' +
      DOE.scenarios(spec).map(x => `<button data-cost="${x.id}">${esc(x.title)}</button>`).join('');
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

  // ---------- cost of a mistake ----------
  const pct = v => `${(100 * v).toFixed(1)}%`;
  function bars(rows, a, b, wrongTitle, refLine) {
    return rows.map(r => [['Correct', r[a], 'var(--s1)'], [wrongTitle, r[b], 'var(--s2)']].map(([name, v, c], i) =>
      `<div class="row" title="${esc(`${r.name}, ${name}: ${pct(v)}`)}"><span>${i === 0 ? `<b>${esc(r.name)}</b>` : ''}</span><div class="track">${refLine ? '<div class="ref"></div>' : ''}<div class="fill" style="width:${100 * v}%;background:${c}"></div></div><span>${pct(v)}</span></div>`).join('')).join('<div style="height:8px"></div>');
  }

  const MISTAKES = {
    splitAsFactorial: 'Your split plot is analysed as an ordinary factorial, with one error term',
    wrongBlocks: 'Your blocks run along the gradient instead of across it',
    ignoreBlocks: 'You leave the blocks out of the analysis',
    ignoreColumns: 'You leave the column blocking out of the analysis',
    pseudo: 'You measure 5 samples in each unit and count them as 5 replicates'
  };
  const outOf100 = v => (v > 0 && v < 0.005 ? 'fewer than 1' : String(Math.round(100 * v)));
  function squares(v, colour, title) {
    const n = Math.round(100 * v);
    return `<figure><figcaption>${title}</figcaption><div class="waffle" role="img" aria-label="${n} of 100">` +
      Array.from({ length: 100 }, (_, i) => `<i${i < n ? ` style="background:${colour}"` : ''}></i>`).join('') +
      `</div><b>${outOf100(v)} of 100</b></figure>`;
  }

  function story(rows) {
    const h = DOE.headline(rows), r = h.row;
    const names = state.cost.spec.factors.map(f => f.name);
    const both = h.row.key === 'AB';
    const diff = $('diff').value, usual = $('usual').value;
    let intro, right, wrong, a, b;
    if (h.kind === 'falseAlarm') {
      intro = both
        ? `Suppose ${esc(names[0])} and ${esc(names[1])} do <b>not</b> interact at all, and 100 researchers each run this trial.`
        : `Suppose ${esc(r.name)} has <b>no effect at all</b>, and 100 researchers each run this trial.`;
      right = `Analysed correctly, about <b>${outOf100(r.fpRight)}</b> would wrongly report an effect.`;
      wrong = `With this mistake, about <b>${outOf100(r.fpWrong)}</b> would.`;
      [a, b] = [r.fpRight, r.fpWrong];
    } else {
      intro = both
        ? `Suppose ${esc(names[0])} and ${esc(names[1])} <b>really do interact</b>, and 100 researchers each run this trial.`
        : `Suppose one level of ${esc(r.name)} <b>really is different</b> from the others${state.cost.custom ? '' : ` (by ${esc(diff)} on a usual value of ${esc(usual)})`}, and 100 researchers each run this trial.`;
      right = `Done correctly, about <b>${outOf100(r.powRight)}</b> detect it.`;
      wrong = h.kind === 'missed' ? `With this mistake, only about <b>${outOf100(r.powWrong)}</b> do.`
        : `With this mistake, about <b>${outOf100(r.powWrong)}</b> do. At these values the mistake changes little.`;
      [a, b] = [r.powRight, r.powWrong];
    }
    const others = rows.filter(x => x !== r).map(x => x.fpWrong > 0.075
      ? `<li>${esc(x.name)}: false reports rise from ${outOf100(x.fpRight)} to ${outOf100(x.fpWrong)} in 100.</li>`
      : `<li>${esc(x.name)}: a real effect is detected by ${outOf100(x.powWrong)} in 100 instead of ${outOf100(x.powRight)}.</li>`).join('');
    const assumed = state.cost.scenario === 'splitAsFactorial' || state.cost.spec.type.startsWith('SPLIT')
      ? ' Main plots are assumed to vary among themselves about as much again as the small units inside them.' : '';
    return `<div class="card"><p>${intro}</p><p>${right}<br>${wrong}</p>` +
      `<div class="waffles">${squares(a, 'var(--s1)', 'Correct')}${squares(b, 'var(--s2)', 'With the mistake')}</div>` +
      (others ? `<p>The other comparisons:</p><ul>${others}</ul>` : '') +
      `</div><p class="hint">These are simulated trials like yours, not your data, so read the numbers as typical values and not as the error in your own results.${assumed}</p>`;
  }

  let costTimer = null;
  function runCost() {
    clearTimeout(costTimer);
    const c = state.cost;
    if (!c) return;
    $('story').innerHTML = '<p>Working it out…</p>';
    $('results').innerHTML = '';
    costTimer = setTimeout(() => {
      // with samples, the CV refers to unit means, which also carry sampling noise
      const scale = c.scenario === 'pseudo' ? Math.sqrt(1.2) : 1;
      const rows = DOE.simulate(c.spec, c.scenario, {
        gradient: Number($('sgrad').value), mainSD: Number($('smain').value), effect: Number($('seffect').value) * scale, nsim: 5000
      });
      const legend = '<div><span class="key" style="background:var(--s1);margin-left:0"></span>Correct<span class="key" style="background:var(--s2)"></span>With the mistake</div>';
      $('story').innerHTML = story(rows);
      $('results').innerHTML =
        `<div class="chart"><h2>False alarms: “significant” when there is no effect (dashed line = 5%)</h2>${legend}${bars(rows, 'fpRight', 'fpWrong', 'With the mistake', true)}</div>` +
        `<div class="chart"><h2>Power: a real effect is detected</h2>${legend}${bars(rows, 'powRight', 'powWrong', 'With the mistake', false)}</div>` +
        '<p class="hint">5000 simulated experiments with a fixed random seed. A rate near 5% carries a simulation error of about ±0.6 percentage points.</p>';
    }, 250);
  }

  const showSliders = () => document.querySelectorAll('input[type=range]').forEach(r => { r.nextElementSibling.textContent = r.value; });

  /* Plain answers set the sliders, which are the single source for the simulation. */
  function fromPlain() {
    const d = DOE.effectSize(Number($('usual').value), Number($('diff').value), Number($('cv').value));
    if (d === null) {
      clearTimeout(costTimer);
      $('story').innerHTML = msg('error', 'Enter numbers above zero for the usual value, the difference and the CV%.');
      $('results').innerHTML = '';
      return;
    }
    state.cost.custom = false;
    $('seffect').value = Math.min(6, Math.max(0.1, d));
    $('sgrad').value = $('uneven').value;
    showSliders();
    runCost();
  }

  const usesGradient = id => ['wrongBlocks', 'ignoreBlocks', 'ignoreColumns'].includes(id);
  function setScenario(id) {
    state.cost.scenario = id;
    $('scenario').value = id;
    $('ctitle').textContent = MISTAKES[id];
    $('unevenbox').style.display = usesGradient(id) ? '' : 'none';
  }
  function openCost(spec, id, from) {
    state.cost = { spec, scenario: id, from };
    $('scenario').innerHTML = DOE.scenarios(spec).map(x => `<option value="${x.id}">${esc(x.title)}</option>`).join('');
    setScenario(id);
    showTab('cost');
    window.scrollTo(0, 0);
    fromPlain();
  }
  $('back').onclick = () => showTab(state.cost ? state.cost.from : 'layout');
  ['usual', 'diff', 'cv', 'uneven'].forEach(id => $(id).addEventListener('input', () => { if (state.cost) fromPlain(); }));
  document.querySelectorAll('input[type=range]').forEach(r => r.addEventListener('input', () => {
    showSliders();
    if (state.cost) { state.cost.custom = true; runCost(); }
  }));
  $('scenario').onchange = () => { setScenario($('scenario').value); runCost(); };
  showSliders();
  ['verdict', 'whatif'].forEach(id => $(id).addEventListener('click', e => {
    const b = e.target.closest('button[data-cost]');
    if (b) openCost(state.rec.spec, b.dataset.cost, 'layout');
  }));
  $('cverdict').addEventListener('click', e => {
    if (e.target.closest('button[data-cost]') && state.claimed) openCost(state.claimed, 'splitAsFactorial', 'check');
  });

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
    // rebuild the pasted trial as the split plot it appears to be, if its blocks are complete
    const split = issues.find(i => i.code === 'looksSplit');
    const complete = !issues.some(i => i.level === 'error' && !i.code);
    state.claimed = split && complete ? {
      type: 'SPLIT_RBD', gradient: 'x', r: dir === 'columns' ? g.cols : g.rows,
      factors: split.factor === 0 ? g.factors : [g.factors[1], g.factors[0]]
    } : null;
    $('cverdict').innerHTML = (hasError ? '' : msg('good', 'No structural fault found for the design you named.')) +
      issues.slice(0, 8).map(i => msg(i.level, i.text) +
        (i.code === 'looksSplit' && state.claimed ? '<p><button class="primary" data-cost="splitAsFactorial">What does this cost me?</button></p>' : '')).join('') +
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
    const tab = name === 'cost' && state.cost ? state.cost.from : name;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    document.querySelectorAll('section').forEach(s => s.classList.toggle('on', s.id === name));
  }
  document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
  function setView(v) {
    view = v;
    document.querySelectorAll('.viewswitch button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
    if (state.rec && state.rec.ok) {
      renderLayout();
      renderKit();
      $('preview').innerHTML = fieldSVG(state.rec.spec, state.layout, { gradient: state.rec.spec.gradient });
    }
    if ($('cfield').innerHTML) runCheck();
  }
  document.querySelectorAll('.viewswitch button').forEach(b => { b.onclick = () => setView(b.dataset.view); });
  window.DOEView = { showTab };
  $('form').addEventListener('input', update);
  update();

  // lets a screen be linked directly, for example index.html#check
  const hash = location.hash.slice(1);
  if ($(hash) && $(hash).tagName === 'SECTION') {
    showTab(hash);
    if (hash === 'cost' && state.rec.ok) openCost(state.rec.spec, DOE.scenarios(state.rec.spec)[0].id, 'layout');
    if (hash === 'check') $('example').click();
  }
})();
