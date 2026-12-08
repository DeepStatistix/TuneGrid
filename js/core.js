/* Design rules, randomisation, ANOVA, layout checks and simulation.
 * No DOM code here, so the same file runs in the browser and under Node tests. */
(function (root) {
  'use strict';

  // ---------- random numbers (seeded, so a plan can be regenerated) ----------
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function normal(rand) {
    let u = 0;
    while (u === 0) u = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  }
  function shuffle(arr, rand) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const range = n => Array.from({ length: n }, (_, i) => i);

  // ---------- F distribution ----------
  function lnGamma(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091,
      -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x;
    const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
    let ser = 1.000000000190015;
    for (const k of c) ser += k / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }
  function betaCF(a, b, x) {
    const tiny = 1e-30;
    let c = 1, d = 1 - (a + b) * x / (a + 1);
    if (Math.abs(d) < tiny) d = tiny;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 300; m++) {
      const m2 = 2 * m;
      let delta = 1;
      for (const aa of [m * (b - m) * x / ((a - 1 + m2) * (a + m2)),
        -(a + m) * (a + b + m) * x / ((a + m2) * (a + 1 + m2))]) {
        d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny;
        c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
        d = 1 / d;
        delta = d * c;
        h *= delta;
      }
      if (Math.abs(delta - 1) < 1e-12) break;
    }
    return h;
  }
  function incBeta(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) +
      a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2)
      ? front * betaCF(a, b, x) / a
      : 1 - front * betaCF(b, a, 1 - x) / b;
  }
  function pF(F, df1, df2) {
    if (!(F > 0)) return 1;
    return incBeta(df2 / 2, df1 / 2, df2 / (df2 + df1 * F));
  }

  // ---------- recommendation ----------
  const NAMES = {
    CRD: 'Completely Randomised Design (CRD)',
    RBD: 'Randomised Block Design (RBD)',
    LSD: 'Latin Square Design (LSD)',
    SPLIT_RBD: 'Split-plot design in randomised blocks',
    SPLIT_CRD: 'Split-plot design with completely randomised main plots'
  };

  /* answers: {factors:[{name, levels:[]}], gradient:'none'|'x'|'y'|'both',
   *           hard: -1 | 0 | 1, r} */
  function recommend(answers) {
    let factors = answers.factors.map(f => ({ name: f.name, levels: f.levels.slice() }));
    const two = factors.length === 2;
    const hard = two ? answers.hard : -1;
    const gradient = answers.gradient;
    let r = answers.r;
    const t = factors.reduce((p, f) => p * f.levels.length, 1);
    const why = [], warnings = [];
    const stop = message => ({ ok: false, message });

    for (const f of factors) {
      if (f.levels.length < 2) return stop(`Factor "${f.name}" needs at least two levels.`);
      if (new Set(f.levels).size !== f.levels.length) return stop(`Factor "${f.name}" has a repeated level name.`);
    }
    if (t > 40) return stop('More than 40 treatment combinations needs incomplete-block or fractional designs, which this version does not cover. Consult a statistician.');
    if (!(Number.isInteger(r) && r >= 2 && r <= 10)) return stop('Use 2 to 10 replications. Without replication there is no estimate of experimental error.');

    let type;
    if (hard >= 0) {
      if (gradient === 'both') return stop('A hard-to-apply factor together with gradients in two directions is outside this version. Consult a statistician.');
      if (hard === 1) factors = [factors[1], factors[0]];
      type = gradient === 'none' ? 'SPLIT_CRD' : 'SPLIT_RBD';
      why.push(`"${factors[0].name}" needs large units, so it is randomised to main plots, and "${factors[1].name}" is randomised to subplots inside each main plot.`);
      why.push('This gives two randomisations and therefore two error terms.');
      why.push(gradient === 'none'
        ? 'There is no known gradient, so main plots are completely randomised.'
        : 'There is a gradient, so complete sets of main plots are grouped into blocks.');
      warnings.push(`"${factors[0].name}" is estimated with less precision than "${factors[1].name}" and the interaction. If it is your main interest and can be applied to small units, use an ordinary factorial instead.`);
    } else if (gradient === 'both') {
      if (t < 3 || t > 8) return stop(`A Latin square needs 3 to 8 treatments; you have ${t}. Row-column or lattice designs are needed here, which this version does not cover.`);
      type = 'LSD';
      r = t;
      why.push('Variation runs in two directions, so both rows and columns are blocked.');
      why.push(`Each treatment appears once in every row and every column, which fixes replications at ${t}.`);
    } else if (gradient === 'none') {
      type = 'CRD';
      why.push('The experimental units are homogeneous, so treatments can be randomised over all of them without restriction.');
    } else {
      type = 'RBD';
      why.push('Variation runs in one direction, so units are grouped into blocks that are uniform inside.');
      why.push('Every block gets every treatment once, in its own random order.');
    }
    if (two && hard < 0) why.push('Both factors can be applied to a single unit, so all combinations are randomised together (factorial treatment structure).');

    if ((type === 'RBD' || type === 'SPLIT_RBD') && t > 16) warnings.push(`A block of ${t} units is unlikely to stay uniform. An incomplete-block design (for example alpha-lattice) may be better.`);

    const spec = { type, factors, r, gradient };
    const errorDf = anovaSkeleton(spec).filter(row => row.isError);
    const last = errorDf[errorDf.length - 1];
    if (last.df < 12) warnings.push(`Only ${last.df} degrees of freedom for error. A common rule of thumb is at least 12; add replications${type === 'LSD' ? ' or repeat the square' : ''}.`);
    if (errorDf.length === 2 && errorDf[0].df < 6) warnings.push(`Only ${errorDf[0].df} degrees of freedom for the main-plot error, so the test of "${factors[0].name}" will be weak.`);
    return { ok: true, spec, name: NAMES[type], why, warnings };
  }

  function designTitle(spec) {
    if (spec.factors.length === 2 && !spec.type.startsWith('SPLIT')) {
      return `${spec.factors[0].levels.length}×${spec.factors[1].levels.length} factorial in ${NAMES[spec.type]}`;
    }
    return NAMES[spec.type];
  }

  const dims = spec => ({ na: spec.factors[0].levels.length, nb: spec.factors[1] ? spec.factors[1].levels.length : 1 });

  // ---------- randomised layout ----------
  /* blockDir 'columns': each block is a vertical strip, strips side by side (west to east).
   * blockDir 'rows': each block is a horizontal strip, stacked north to south. */
  const correctBlockDir = gradient => (gradient === 'y' ? 'rows' : 'columns');

  function makeLayout(spec, seed, blockDir) {
    const rand = typeof seed === 'function' ? seed : rng(seed);
    const dir = blockDir || correctBlockDir(spec.gradient);
    const { na, nb } = dims(spec);
    const t = na * nb, r = spec.r;
    const combos = [];
    for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) combos.push({ a, b });
    const plots = [];
    // "along" is the position inside a strip, "strip" is which strip
    const place = (strip, along, extra) => plots.push(Object.assign(
      dir === 'columns' ? { row: along, col: strip } : { row: strip, col: along }, extra));

    if (spec.type === 'CRD') {
      const n = t * r, cols = Math.ceil(Math.sqrt(n));
      const all = shuffle(range(n).map(i => combos[i % t]), rand);
      all.forEach((c, i) => plots.push({ row: Math.floor(i / cols), col: i % cols, block: null, main: null, a: c.a, b: c.b }));
    } else if (spec.type === 'RBD') {
      for (let k = 0; k < r; k++) shuffle(combos, rand).forEach((c, i) => place(k, i, { block: k, main: null, a: c.a, b: c.b }));
    } else if (spec.type === 'LSD') {
      const rp = shuffle(range(t), rand), cp = shuffle(range(t), rand), sp = shuffle(range(t), rand);
      for (let i = 0; i < t; i++) for (let j = 0; j < t; j++) {
        const c = combos[sp[(rp[i] + cp[j]) % t]];
        plots.push({ row: i, col: j, block: null, main: null, a: c.a, b: c.b });
      }
    } else if (spec.type === 'SPLIT_RBD') {
      for (let k = 0; k < r; k++) shuffle(range(na), rand).forEach((a, m) => {
        shuffle(range(nb), rand).forEach((b, s) => place(k, m * nb + s, { block: k, main: k * na + m, a, b }));
      });
    } else if (spec.type === 'SPLIT_CRD') {
      const order = shuffle(range(na * r).map(i => i % na), rand);
      order.forEach((a, m) => {
        const strip = m % r, slot = Math.floor(m / r);
        shuffle(range(nb), rand).forEach((b, s) => place(strip, slot * nb + s, { block: null, main: m, a, b }));
      });
    } else {
      throw new Error('Unknown design ' + spec.type);
    }
    plots.sort((p, q) => p.row - q.row || p.col - q.col);
    plots.forEach((p, i) => { p.id = i + 1; });
    return { plots, blockDir: dir, rows: Math.max(...plots.map(p => p.row)) + 1, cols: Math.max(...plots.map(p => p.col)) + 1 };
  }

  const label = (spec, p) => spec.factors.length === 2
    ? `${spec.factors[0].levels[p.a]}:${spec.factors[1].levels[p.b]}`
    : spec.factors[0].levels[p.a];

  // ---------- checks on a layout ----------
  const groupBy = (arr, key) => {
    const m = new Map();
    for (const x of arr) {
      const k = key(x);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    return m;
  };
  const factorialLn = n => lnGamma(n + 1);

  /* Chance that independent randomisation puts every level of one factor
   * side by side in every block, as a split plot would. */
  function chanceGrouped(na, nb, blocks) {
    return Math.exp(blocks * (factorialLn(na) + na * factorialLn(nb) - factorialLn(na * nb)));
  }

  function levelsAreContiguous(strip, key) {
    const seen = new Set();
    let prev = null;
    for (const p of strip) {
      const v = key(p);
      if (v !== prev) {
        if (seen.has(v)) return false;
        seen.add(v);
        prev = v;
      }
    }
    return true;
  }

  /* claim: 'CRD'|'RBD'|'LSD'|'SPLIT_RBD'|'SPLIT_CRD'.
   * plots need row, col, a, b; block and main are derived from blockDir. */
  function checkLayout(plots, claim, blockDir, na, nb, names) {
    const issues = [];
    const add = (level, text, cells, extra) => issues.push(Object.assign({ level, text, cells: cells || [] }, extra));
    const t = na * nb;
    const fa = (names && names[0]) || 'factor A';
    const fb = (names && names[1]) || 'factor B';
    const trt = p => p.a * nb + p.b;
    const stripOf = p => (blockDir === 'columns' ? p.col : p.row);
    const alongOf = p => (blockDir === 'columns' ? p.row : p.col);
    const strips = [...groupBy(plots, stripOf).entries()].sort((x, y) => x[0] - y[0])
      .map(e => e[1].sort((p, q) => alongOf(p) - alongOf(q)));
    const counts = range(t).map(i => plots.filter(p => trt(p) === i).length);

    if (counts.some(c => c === 0)) add('error', `${counts.filter(c => c === 0).length} treatment combination(s) never appear in the layout.`);
    if (counts.some(c => c === 1)) add('error', 'At least one treatment appears only once. It has no replication.');
    if (new Set(counts).size > 1) add('warn', `Replication is unequal (from ${Math.min(...counts)} to ${Math.max(...counts)} units per treatment). The textbook formulae for balanced designs do not apply.`);

    if (claim === 'RBD' || claim === 'SPLIT_RBD') {
      if (strips.length < 2) add('error', 'There is only one block, so there is nothing to compare blocks across.');
      strips.forEach((s, k) => {
        const seen = new Set(s.map(trt));
        if (seen.size !== t || s.length !== t) add('error', `Block ${k + 1} does not hold every treatment exactly once (${s.length} units, ${seen.size} of ${t} treatments). This is not a complete block.`, s.map(p => p.id));
      });
    }

    if (claim === 'RBD' && strips.length > 1) {
      const orders = new Set(strips.map(s => s.map(trt).join(',')));
      if (orders.size === 1) add('error', 'Every block has the treatments in the same order. The layout is systematic, not randomised.');
      if (na > 1 && nb > 1 && strips.every(s => s.length === t)) {
        for (const [key, name, outer, inner, which] of [[p => p.a, fa, na, nb, 0], [p => p.b, fb, nb, na, 1]]) {
          if (strips.every(s => levelsAreContiguous(s, key))) {
            const pr = chanceGrouped(outer, inner, strips.length);
            if (pr < 0.01) add('error', `In every block, units with the same level of ${name} sit together. Independent randomisation would do this with probability ${pr.toExponential(1)}. This looks like a split plot with ${name} on main plots: if ${name} was applied to the whole group at once, analyse it as a split plot with two error terms.`, [], { code: 'looksSplit', factor: which });
          }
        }
      }
    }

    if (claim === 'LSD') {
      const rows = [...groupBy(plots, p => p.row).values()], cols = [...groupBy(plots, p => p.col).values()];
      if (rows.length !== t || cols.length !== t || plots.length !== t * t) add('error', `A Latin square with ${t} treatments needs exactly ${t} rows and ${t} columns; this layout is ${rows.length} × ${cols.length}.`);
      rows.forEach((s, i) => { if (new Set(s.map(trt)).size !== s.length) add('error', `Row ${i + 1} repeats a treatment.`, s.map(p => p.id)); });
      cols.forEach((s, i) => { if (new Set(s.map(trt)).size !== s.length) add('error', `Column ${i + 1} repeats a treatment.`, s.map(p => p.id)); });
    }

    if (claim === 'CRD') {
      const rows = [...groupBy(plots, p => p.row).values()], cols = [...groupBy(plots, p => p.col).values()];
      const clumped = list => list.every(s => new Set(s.map(trt)).size === 1);
      if (t > 1 && (clumped(rows) || clumped(cols))) add('error', 'Each row (or column) holds a single treatment. Treatments are not randomised over units, and any position effect is mixed up with the treatment effect.');
      else if (strips.length > 1 && strips.every(s => s.length === t && new Set(s.map(trt)).size === t)) add('warn', 'Every strip holds each treatment once. If you randomised inside strips, this is an RBD and the block term belongs in the analysis.');
    }

    if (claim === 'SPLIT_RBD' || claim === 'SPLIT_CRD') {
      if (na < 2 || nb < 2) add('error', 'A split plot needs two factors. Write each cell as mainlevel:sublevel.');
      else {
        // main plot = run of nb neighbouring units inside a strip
        const mains = [];
        strips.forEach(s => { for (let i = 0; i < s.length; i += nb) mains.push(s.slice(i, i + nb)); });
        const mixed = mains.filter(m => new Set(m.map(p => p.a)).size > 1);
        if (mixed.length) add('error', `${mixed.length} main plot(s) contain more than one level of ${fa}. The main-plot factor must be constant over its whole main plot.`, mixed.flat().map(p => p.id));
        const bad = mains.filter(m => m.length !== nb || new Set(m.map(p => p.b)).size !== nb);
        if (bad.length) add('error', `${bad.length} main plot(s) do not hold every level of ${fb} once.`, bad.flat().map(p => p.id));
        const subOrders = new Set(mains.map(m => m.map(p => p.b).join(',')));
        const chanceSame = Math.pow(Math.exp(-factorialLn(nb)), mains.length - 1);
        if (mains.length > 1 && subOrders.size === 1 && chanceSame < 0.01) add('error', `${fb} is in the same order in every main plot. Subplots were not randomised. If ${fb} was applied in continuous strips across main plots, this is a strip-plot design.`);
      }
    }
    return issues;
  }

  /* Parse a pasted grid: one field row per line, cells split by comma or tab. */
  function parseGrid(text) {
    const lines = text.trim().split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return { ok: false, message: 'Paste your layout first.' };
    const grid = lines.map(l => l.split(l.includes('\t') ? '\t' : ',').map(c => c.trim()));
    if (new Set(grid.map(g => g.length)).size > 1) return { ok: false, message: 'Every line needs the same number of cells.' };
    const cells = grid.flat();
    if (cells.some(c => !c)) return { ok: false, message: 'There is an empty cell.' };
    const twoCount = cells.filter(c => c.includes(':')).length;
    if (twoCount && twoCount !== cells.length) return { ok: false, message: 'Some cells have two factors (a:b) and some do not.' };
    const parts = cells.map(c => c.split(':').map(s => s.trim()));
    const sortLv = s => [...new Set(s)].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
    const A = sortLv(parts.map(p => p[0]));
    const B = twoCount ? sortLv(parts.map(p => p[1])) : [''];
    const w = grid[0].length;
    const plots = parts.map((p, i) => ({ id: i + 1, row: Math.floor(i / w), col: i % w, a: A.indexOf(p[0]), b: twoCount ? B.indexOf(p[1]) : 0 }));
    const factors = twoCount ? [{ name: 'factor A', levels: A }, { name: 'factor B', levels: B }] : [{ name: 'treatment', levels: A }];
    return { ok: true, plots, factors, rows: grid.length, cols: w };
  }

  // ---------- ANOVA for balanced layouts ----------
  function anovaSkeleton(spec) {
    const { na, nb } = dims(spec);
    const t = na * nb, r = spec.r, N = t * r;
    const fa = spec.factors[0].name, fb = spec.factors[1] ? spec.factors[1].name : '';
    const rows = [];
    const add = (key, source, df, extra) => rows.push(Object.assign({ key, source, df }, extra));
    if (spec.type === 'RBD' || spec.type === 'SPLIT_RBD') add('block', 'Blocks', r - 1);
    if (spec.type === 'LSD') { add('row', 'Rows', t - 1); add('col', 'Columns', t - 1); }
    if (spec.type.startsWith('SPLIT')) {
      add('A', fa, na - 1, { error: 'Ea' });
      add('Ea', 'Error (a): main plots', spec.type === 'SPLIT_RBD' ? (r - 1) * (na - 1) : na * (r - 1), { isError: true });
      add('B', fb, nb - 1, { error: 'Eb' });
      add('AB', `${fa} × ${fb}`, (na - 1) * (nb - 1), { error: 'Eb' });
      add('Eb', 'Error (b): subplots', na * (nb - 1) * (r - 1), { isError: true });
    } else {
      add('A', fa, na - 1, { error: 'E' });
      if (nb > 1) { add('B', fb, nb - 1, { error: 'E' }); add('AB', `${fa} × ${fb}`, (na - 1) * (nb - 1), { error: 'E' }); }
      const used = rows.reduce((s, x) => s + x.df, 0);
      add('E', 'Error', N - 1 - used, { isError: true });
    }
    add('total', 'Total', N - 1);
    return rows;
  }

  function ssBetween(y, plots, key, grand) {
    const sum = new Map(), n = new Map();
    for (let i = 0; i < y.length; i++) {
      const k = key(plots[i]);
      sum.set(k, (sum.get(k) || 0) + y[i]);
      n.set(k, (n.get(k) || 0) + 1);
    }
    let ss = 0;
    for (const [k, s] of sum) ss += n.get(k) * (s / n.get(k) - grand) ** 2;
    return ss;
  }

  /* Returns rows of the ANOVA table with ss, ms, F and p. */
  function anova(y, plots, spec) {
    const grand = y.reduce((s, v) => s + v, 0) / y.length;
    const ss = key => ssBetween(y, plots, key, grand);
    const { nb } = dims(spec);
    const table = anovaSkeleton(spec).map(row => Object.assign({}, row));
    const val = {};
    val.total = y.reduce((s, v) => s + (v - grand) ** 2, 0);
    val.A = ss(p => p.a);
    val.B = nb > 1 ? ss(p => p.b) : 0;
    val.AB = nb > 1 ? ss(p => p.a * 1000 + p.b) - val.A - val.B : 0;
    if (spec.type === 'RBD' || spec.type === 'SPLIT_RBD') val.block = ss(p => p.block);
    if (spec.type === 'LSD') { val.row = ss(p => p.row); val.col = ss(p => p.col); }
    if (spec.type.startsWith('SPLIT')) {
      val.Ea = ss(p => p.main) - val.A - (val.block || 0);
      val.Eb = val.total - ss(p => p.main) - val.B - val.AB;
    } else {
      val.E = val.total - val.A - val.B - val.AB - (val.block || 0) - (val.row || 0) - (val.col || 0);
    }
    const byKey = {};
    for (const row of table) { row.ss = val[row.key]; row.ms = row.ss / row.df; byKey[row.key] = row; }
    for (const row of table) {
      if (row.error) {
        row.F = row.ms / byKey[row.error].ms;
        row.p = pF(row.F, row.df, byKey[row.error].df);
      }
    }
    return table;
  }

  // ---------- cost of being wrong ----------
  function scenarios(spec) {
    const list = [];
    const blocked = spec.type === 'RBD' || spec.type === 'SPLIT_RBD';
    if (spec.type === 'SPLIT_RBD') list.push({ id: 'splitAsFactorial', title: 'Split plot analysed as an ordinary factorial RBD' });
    if (spec.type === 'SPLIT_CRD') list.push({ id: 'splitAsFactorial', title: 'Split plot analysed as an ordinary factorial CRD' });
    if (blocked && (spec.gradient === 'x' || spec.gradient === 'y')) list.push({ id: 'wrongBlocks', title: 'Blocks laid along the gradient instead of across it' });
    if (spec.type === 'RBD') list.push({ id: 'ignoreBlocks', title: 'Blocks left out of the analysis (analysed as CRD)' });
    if (spec.type === 'LSD') list.push({ id: 'ignoreColumns', title: 'Column blocking left out of the analysis (analysed as RBD)' });
    list.push({ id: 'pseudo', title: 'Several samples per unit counted as replicates' });
    return list;
  }

  /* All standard deviations are in units of the unit-to-unit error SD. */
  function simulate(spec, scenarioId, opt) {
    const o = Object.assign({ nsim: 2000, gradient: 3, mainSD: 1, effect: 1.5, samples: 5, sampleSD: 1, alpha: 0.05, seed: 1 }, opt);
    const rand = rng(o.seed);
    const { na, nb } = dims(spec);
    const terms = nb > 1 ? ['A', 'B', 'AB'] : ['A'];
    const names = { A: spec.factors[0].name, B: spec.factors[1] && spec.factors[1].name, AB: 'Interaction' };
    const result = {};
    for (const k of terms) result[k] = { name: names[k], fpRight: 0, fpWrong: 0, powRight: 0, powWrong: 0 };

    // effects are orthogonal, so all three can be added at once
    const effect = p => {
      let e = p.a === 0 ? o.effect : 0;
      if (nb > 1) {
        e += p.b === 0 ? o.effect : 0;
        e += o.effect * ((p.a === 0 ? 1 : 0) - 1 / na) * ((p.b === 0 ? 1 : 0) - 1 / nb) * 2;
      }
      return e;
    };
    const usesX = spec.gradient === 'x' || spec.gradient === 'both';
    const usesY = spec.gradient === 'y' || spec.gradient === 'both';
    const field = (lay, p) => o.gradient *
      ((usesX ? (p.col + 0.5) / lay.cols - 0.5 : 0) + (usesY ? (p.row + 0.5) / lay.rows - 0.5 : 0));

    const ignore = (table, drop) => {
      // pool the dropped terms into the error
      const err = table.find(r => r.key === 'E');
      let ssE = err.ss, dfE = err.df;
      for (const row of table) if (drop.includes(row.key)) { ssE += row.ss; dfE += row.df; }
      return table.filter(r => r.error).map(r => ({ key: r.key, p: pF(r.ms / (ssE / dfE), r.df, dfE) }));
    };

    for (let s = 0; s < o.nsim; s++) {
      const layout = makeLayout(spec, rand);
      const plots = layout.plots;
      const mainErr = new Map();
      const noise = plots.map(p => {
        let v = normal(rand);
        if (p.main !== null) {
          if (!mainErr.has(p.main)) mainErr.set(p.main, normal(rand) * o.mainSD);
          v += mainErr.get(p.main);
        }
        return v;
      });
      let wrongLayout = null;
      if (scenarioId === 'wrongBlocks') {
        wrongLayout = makeLayout(spec, rand, layout.blockDir === 'columns' ? 'rows' : 'columns');
      }
      const within = scenarioId === 'pseudo'
        ? plots.map(() => range(o.samples).map(() => normal(rand) * o.sampleSD)) : null;

      for (const hasEffect of [false, true]) {
        const response = (lay, p, i) => field(lay, p) + noise[i] + (hasEffect ? effect(p) : 0);
        const y = plots.map((p, i) => response(layout, p, i));
        let right, wrong;
        if (scenarioId === 'pseudo') {
          const means = y.map((v, i) => v + within[i].reduce((a, b) => a + b, 0) / o.samples);
          right = anova(means, plots, spec);
          wrong = pseudoAnalysis(y, within, plots, spec, right);
        } else {
          right = anova(y, plots, spec);
          if (scenarioId === 'splitAsFactorial') {
            const flat = Object.assign({}, spec, { type: spec.type === 'SPLIT_RBD' ? 'RBD' : 'CRD' });
            wrong = anova(y, plots, flat);
          } else if (scenarioId === 'wrongBlocks') {
            wrong = anova(wrongLayout.plots.map((p, i) => response(wrongLayout, p, i)), wrongLayout.plots, spec);
          } else if (scenarioId === 'ignoreBlocks') {
            wrong = ignore(right, ['block']);
          } else if (scenarioId === 'ignoreColumns') {
            wrong = ignore(right, ['col']);
          }
        }
        for (const k of terms) {
          const pr = right.find(r => r.key === k).p, pw = wrong.find(r => r.key === k).p;
          if (pr < o.alpha) result[k][hasEffect ? 'powRight' : 'fpRight']++;
          if (pw < o.alpha) result[k][hasEffect ? 'powWrong' : 'fpWrong']++;
        }
      }
    }
    for (const k of terms) for (const f of ['fpRight', 'fpWrong', 'powRight', 'powWrong']) result[k][f] /= o.nsim;
    return terms.map(k => Object.assign({ key: k }, result[k]));
  }

  /* Each sample treated as an independent unit: within-unit variation is pooled
   * with the unit error and the degrees of freedom are inflated. */
  function pseudoAnalysis(y, within, plots, spec, meansTable) {
    const m = within[0].length;
    let ssWithin = 0;
    for (const w of within) {
      const mean = w.reduce((a, b) => a + b, 0) / m;
      for (const v of w) ssWithin += (v - mean) ** 2;
    }
    const errors = meansTable.filter(r => r.isError);
    let ssE = ssWithin, dfE = y.length * (m - 1);
    for (const e of errors) { ssE += e.ss * m; dfE += e.df; }
    return meansTable.filter(r => r.error).map(r => ({ key: r.key, p: pF(r.ms * m / (ssE / dfE), r.df, dfE) }));
  }

  // ---------- plain-language summary of a simulation ----------
  /* Effect in units of the plot-to-plot standard deviation, from numbers a
   * researcher knows: usual value, difference that matters, CV%. */
  function effectSize(usual, difference, cv) {
    if (!(usual > 0 && difference > 0 && cv > 0)) return null;
    return (100 * difference / usual) / cv;
  }

  /* Picks the one story worth telling from the simulation rows. A main factor is
   * preferred over the interaction, which is harder to explain. */
  function headline(rows) {
    const pick = (test, score) => {
      const hit = rows.filter(test);
      if (!hit.length) return null;
      const main = hit.filter(r => r.key !== 'AB');
      return (main.length ? main : hit).reduce((best, r) => (score(r) > score(best) ? r : best));
    };
    const alarm = pick(r => r.fpWrong > 0.075, r => r.fpWrong);
    if (alarm) return { kind: 'falseAlarm', row: alarm };
    const loss = r => r.powRight - r.powWrong;
    const missed = pick(r => loss(r) > 0.05, loss);
    if (missed) return { kind: 'missed', row: missed };
    return { kind: 'small', row: pick(() => true, loss) };
  }

  // ---------- text for the field kit ----------
  function methodsText(spec, seed, unit) {
    const { na, nb } = dims(spec);
    const f = spec.factors;
    const list = x => `${x.name} (${x.levels.length} levels: ${x.levels.join(', ')})`;
    let text = f.length === 2
      ? `The experiment studied two factors, ${list(f[0])} and ${list(f[1])}, `
      : `The experiment compared ${na} levels of ${f[0].name} (${f[0].levels.join(', ')}) `;
    text += `in a ${designTitle(spec)} with ${spec.r} replications, giving ${na * nb * spec.r} experimental ${unit}s. `;
    if (spec.type === 'CRD') text += `Treatments were allocated to ${unit}s completely at random. `;
    if (spec.type === 'RBD') text += `Each block held every treatment once, and treatments were randomised independently within each block. `;
    if (spec.type === 'LSD') text += `Each treatment occurred once in every row and every column; rows, columns and treatment symbols were randomly permuted. `;
    if (spec.type.startsWith('SPLIT')) {
      text += `${f[0].name} was randomised to main plots${spec.type === 'SPLIT_RBD' ? ' within each block' : ' completely at random'}, and ${f[1].name} was randomised independently to subplots within each main plot. `;
    }
    text += `The randomisation used seed ${seed}. `;
    text += spec.type.startsWith('SPLIT')
      ? `Data are to be analysed by analysis of variance with separate main-plot and subplot error terms.`
      : `Data are to be analysed by analysis of variance with ${spec.type === 'RBD' ? 'blocks and treatments' : spec.type === 'LSD' ? 'rows, columns and treatments' : 'treatments'} as sources of variation.`;
    return text;
  }

  const api = { rng, pF, recommend, designTitle, makeLayout, correctBlockDir, label, checkLayout, parseGrid, anovaSkeleton, anova, scenarios, simulate, effectSize, headline, methodsText, dims };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DOE = api;
})(this);
