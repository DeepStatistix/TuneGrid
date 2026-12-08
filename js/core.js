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
    SPLIT_CRD: 'Split-plot design with completely randomised main plots',
    CROSS: 'Change-over design (Williams)',
    AUG: 'Augmented block design',
    ALPHA: 'Alpha-lattice design'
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

  // ---------- livestock ----------
  /* Williams sequences: each treatment appears once per animal and per period, and
   * follows every other treatment equally often. Odd t needs two squares. */
  function williams(t) {
    const first = [0];
    for (let i = 1; first.length < t; i++) {
      first.push(i);
      if (first.length < t) first.push(t - i);
    }
    const square = range(t).map(s => first.map(v => (v + s) % t));
    return t % 2 === 0 ? square : square.concat(square.map(q => q.slice().reverse()));
  }

  /* a: {factors, unitType:'animal'|'pen', differ:'none'|'weight'|'litter'|'other',
   *     repeatable:bool, animals, r} */
  function recommendLivestock(a) {
    const factors = a.factors.map(f => ({ name: f.name, levels: f.levels.slice() }));
    const t = factors.reduce((p, f) => p * f.levels.length, 1);
    if (!a.repeatable) {
      const rec = recommend({ factors, gradient: a.differ === 'none' ? 'none' : 'y', hard: -1, r: a.r });
      if (!rec.ok) return rec;
      const unit = a.unitType === 'pen' ? 'pen' : 'animal';
      rec.spec.livestock = { unit, blockBy: a.differ === 'none' ? null : a.differ };
      const groups = { weight: 'initial weight', litter: 'litter', other: 'a trait known before the start' };
      rec.why = [a.differ === 'none'
        ? `The ${unit}s are alike at the start, so treatments are randomised over all of them.`
        : `Animals differ in ${groups[a.differ]}, so ${unit}s alike in this respect form a block, and each block gets every treatment once.`];
      rec.why.push(unit === 'pen'
        ? 'The treatment is given to a whole pen, so the pen is the experimental unit. Animals inside a pen are samples, not replicates: analyse pen means.'
        : 'Each animal receives its treatment on its own, so the animal is the experimental unit.');
      if (t > 1 && factors.length === 2) rec.why.push('All combinations of the two factors are randomised together.');
      if (a.differ === 'litter') rec.warnings.push(`Each litter needs at least ${t} suitable animals${unit === 'pen' ? ' per pen set' : ''}. If litters are smaller, an incomplete-block design is needed.`);
      if (a.differ !== 'weight') rec.warnings.push('Record initial body weight. It can be used as a covariate (analysis of covariance) to sharpen the comparison.');
      return rec;
    }
    if (t < 2 || t > 6) return { ok: false, message: `A change-over design here needs 2 to 6 treatments; you have ${t}. Longer sequences are rarely practical.` };
    const base = williams(t).length;
    if (!(Number.isInteger(a.animals) && a.animals >= 2 && a.animals <= 48)) return { ok: false, message: 'Give the number of animals, from 2 to 48.' };
    const n = Math.ceil(Math.max(a.animals, base === t && t === 2 ? 4 : base) / base) * base;
    const spec = { type: 'CROSS', factors, r: n, gradient: 'y', livestock: { unit: 'animal', blockBy: null } };
    const why = [
      'Each animal receives every treatment in turn, so differences between animals are removed from the comparison.',
      'Periods are balanced too: every treatment appears equally often in every period.',
      'In a Williams design every treatment follows every other equally often, so carry-over does not favour any one of them.'
    ];
    const warnings = [
      'Use this only when the effect of a treatment wears off. Leave a washout or adaptation period between treatments, and never use it for growth, mortality or other lasting effects.',
      'The analysis shown assumes the washout removed any carry-over.'
    ];
    if (n !== a.animals) warnings.push(`A balanced set needs a multiple of ${base} animals, so ${n} are used instead of ${a.animals}.`);
    const df = (n - 2) * (t - 1);
    if (df < 12) warnings.push(`Only ${df} degrees of freedom for error. Add another set of ${base} animals.`);
    return { ok: true, spec, name: NAMES.CROSS, why, warnings };
  }

  // ---------- breeding ----------
  /* Search for the generating array of an alpha design with v = s*k entries, so that
   * pairs of entries share a block as rarely as possible. */
  function alphaArray(s, k, r, rand) {
    const cost = arr => {
      const together = new Map();
      for (let i = 0; i < r; i++) for (let b = 0; b < s; b++) {
        const block = range(k).map(j => j * s + (arr[j][i] + b) % s);
        for (let x = 0; x < k; x++) for (let y = x + 1; y < k; y++) {
          const key = block[x] * 1000 + block[y];
          together.set(key, (together.get(key) || 0) + 1);
        }
      }
      let sum = 0, max = 0;
      for (const c of together.values()) { sum += c * (c - 1); max = Math.max(max, c); }
      return { sum, max };
    };
    let best = null;
    for (let start = 0; start < 40 && !(best && best.sum === 0); start++) {
      const arr = range(k).map(j => range(r).map(i => (i === 0 || j === 0 ? 0 : Math.floor(rand() * s))));
      let now = cost(arr), better = true;
      while (better && now.sum > 0) {
        better = false;
        for (let j = 1; j < k; j++) for (let i = 1; i < r; i++) {
          let keep = arr[j][i];
          for (let v = 0; v < s; v++) {
            arr[j][i] = v;
            const c = cost(arr);
            if (c.sum < now.sum) { now = c; keep = v; better = true; }
          }
          arr[j][i] = keep;
        }
      }
      if (!best || now.sum < best.sum) best = { arr: arr.map(x => x.slice()), sum: now.sum, max: now.max };
    }
    return best;
  }

  /* a: {lines, checks:[], replicated:bool, blocks, blockSize, r, gradient} */
  function recommendBreeding(a) {
    const stop = message => ({ ok: false, message });
    const c = a.checks.length;
    if (new Set(a.checks).size !== c) return stop('A check variety is listed twice.');
    if (!(Number.isInteger(a.lines) && a.lines >= 4)) return stop('Give the number of new lines (at least 4).');
    const lines = range(a.lines).map(i => `L${i + 1}`);
    if (lines.some(x => a.checks.includes(x))) return stop('Name the checks differently from L1, L2, …');
    const gradient = a.gradient === 'y' ? 'y' : 'x';
    const why = [], warnings = [];
    if (a.gradient === 'both') warnings.push('Variation in two directions calls for a row-column design, which is not covered yet. Blocks here control one direction only.');

    if (!a.replicated) {
      if (c < 2) return stop('An augmented design needs at least 2 check varieties. Three or four are better.');
      if (a.lines > 200) return stop('This version handles up to 200 new lines.');
      const b = a.blocks;
      if (!(Number.isInteger(b) && b >= 2 && b <= 20)) return stop('Use 2 to 20 blocks.');
      if (b > a.lines) return stop('There are more blocks than new lines.');
      const df = (b - 1) * (c - 1);
      why.push('Seed or space allows only one plot for each new line, so the new lines are not replicated.');
      why.push(`The ${c} checks are repeated in every block. They measure the differences between blocks and the experimental error, and line values are adjusted with them.`);
      if (df < 12) warnings.push(`Only ${df} degrees of freedom for error. With ${c} checks use at least ${Math.ceil(12 / (c - 1)) + 1} blocks, or add checks.`);
      warnings.push('Comparisons between new lines are imprecise because each has one plot. Use this to screen, then test the selected lines with replication.');
      const spec = { type: 'AUG', factors: [{ name: 'Entry', levels: a.checks.concat(lines) }], r: 1, checks: c, blocks: b, gradient };
      return { ok: true, spec, name: NAMES.AUG, why, warnings };
    }

    const v = a.lines + c, k = a.blockSize, r = a.r;
    if (v > 120) return stop('This version builds alpha-lattices for up to 120 entries.');
    if (!(Number.isInteger(r) && r >= 2 && r <= 4)) return stop('Use 2 to 4 replications for an alpha-lattice.');
    if (!(Number.isInteger(k) && k >= 2 && k < v)) return stop('Give a block size smaller than the number of entries.');
    if (v % k !== 0) {
      const fit = range(Math.min(20, v - 1)).map(i => i + 2).filter(x => x < v && v % x === 0);
      return stop(`${v} entries (lines plus checks) cannot be split into blocks of ${k}. ${fit.length ? `Block sizes that fit: ${fit.join(', ')}.` : 'Change the number of lines or checks.'}`);
    }
    const s = v / k;
    if (s < 2) return stop('Each replication needs at least 2 blocks.');
    why.push(`${v} entries are too many for one uniform block, so each replication is cut into ${s} small blocks of ${k} plots.`);
    why.push('Every replication still contains every entry once, so it can also be analysed as a randomised block design if blocking turns out not to help.');
    if (v <= 16) warnings.push('With 16 or fewer entries an ordinary randomised block design is usually adequate and simpler.');
    if (k > s) warnings.push(`Blocks of ${k} with only ${s} blocks per replication force some pairs to meet more than once. A block size near the square root of ${v} works better.`);
    const spec = { type: 'ALPHA', factors: [{ name: 'Entry', levels: a.checks.concat(lines) }], r, checks: c, blockSize: k, gradient };
    spec.array = alphaArray(s, k, r, rng(1));
    return { ok: true, spec, name: NAMES.ALPHA, why, warnings };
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
    } else if (spec.type === 'CROSS') {
      const relabel = shuffle(range(t), rand), base = williams(t);
      const sequences = shuffle(range(r).map(i => base[i % base.length]), rand);
      sequences.forEach((seq, animal) => seq.forEach((v, period) => {
        const c = combos[relabel[v]];
        plots.push({ row: period, col: animal, block: null, main: null, a: c.a, b: c.b });
      }));
    } else if (spec.type === 'AUG') {
      const c = spec.checks, b = spec.blocks;
      const lines = shuffle(range(na - c).map(i => i + c), rand);
      for (let k = 0; k < b; k++) {
        const mine = lines.filter((_, i) => i % b === k);
        shuffle(range(c).concat(mine), rand).forEach((a, i) => place(k, i, { block: k, main: null, a, b: 0 }));
      }
    } else if (spec.type === 'ALPHA') {
      const k = spec.blockSize, blocks = na / k, entry = shuffle(range(na), rand);
      for (let i = 0; i < r; i++) shuffle(range(blocks), rand).forEach((g, pos) => {
        const members = shuffle(range(k).map(j => entry[j * blocks + (spec.array.arr[j][i] + g) % blocks]), rand);
        members.forEach((a, slot) => place(i * blocks + pos, slot, { block: i * blocks + pos, rep: i, main: null, a, b: 0 }));
      });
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

    if (claim === 'CROSS') {
      const animals = [...groupBy(plots, p => p.col).entries()].sort((x, y) => x[0] - y[0]).map(e => e[1].sort((p, q) => p.row - q.row));
      const periods = [...groupBy(plots, p => p.row).values()];
      animals.forEach((s, i) => {
        if (s.length !== t || new Set(s.map(trt)).size !== t) add('error', `Animal ${i + 1} does not receive every treatment exactly once.`, s.map(p => p.id));
      });
      periods.forEach((s, i) => {
        const n = range(t).map(v => s.filter(p => trt(p) === v).length);
        if (Math.max(...n) !== Math.min(...n)) add('error', `Period ${i + 1} gives some treatments more often than others, so treatment and period are mixed up.`, s.map(p => p.id));
      });
      if (!issues.length) {
        const follows = new Map();
        animals.forEach(s => { for (let i = 1; i < s.length; i++) { const key = `${trt(s[i - 1])}>${trt(s[i])}`; follows.set(key, (follows.get(key) || 0) + 1); } });
        const n = [...follows.values()];
        if (follows.size !== t * (t - 1) || Math.max(...n) !== Math.min(...n)) add('warn', 'Treatments do not follow one another equally often, so carry-over from the previous period can favour some treatments.');
      }
      return issues;
    }
    if (claim === 'AUG') {
      const c = plots.checks;
      const blocks = [...groupBy(plots, stripOf).entries()].sort((x, y) => x[0] - y[0]);
      blocks.forEach(([, s], i) => {
        for (let v = 0; v < c; v++) if (s.filter(p => p.a === v).length !== 1) { add('error', `Block ${i + 1} does not hold every check exactly once.`, s.map(p => p.id)); break; }
      });
      if (counts.slice(c).some(n => n !== 1)) add('error', 'Every new line must appear exactly once.');
      return issues;
    }
    if (claim === 'ALPHA') {
      const reps = [...groupBy(plots, p => p.rep).values()];
      reps.forEach((s, i) => { if (new Set(s.map(trt)).size !== t || s.length !== t) add('error', `Replication ${i + 1} does not hold every entry exactly once.`, s.map(p => p.id)); });
      const together = new Map();
      for (const s of groupBy(plots, stripOf).values()) {
        const ids = s.map(trt).sort((x, y) => x - y);
        if (new Set(ids).size !== ids.length) add('error', 'A block holds the same entry twice.', s.map(p => p.id));
        for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) together.set(`${ids[i]},${ids[j]}`, (together.get(`${ids[i]},${ids[j]}`) || 0) + 1);
      }
      const most = Math.max(...together.values());
      if (most > plots.expectedMax) add('warn', `Some pairs of entries now share a block ${most} times, more than in the generated design, so comparisons are less even.`);
      return issues;
    }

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
    if (spec.type === 'AUG') {
      const c = spec.checks, b = spec.blocks, v = spec.factors[0].levels.length;
      add('block', 'Blocks (ignoring entries)', b - 1);
      add('A', 'Entries (adjusted for blocks)', v - 1, { error: 'E' });
      add('E', 'Error (from the checks)', (b - 1) * (c - 1), { isError: true });
      add('total', 'Total', b * c + (v - c) - 1);
      return rows;
    }
    if (spec.type === 'ALPHA') {
      const v = spec.factors[0].levels.length, blocks = v / spec.blockSize;
      add('rep', 'Replications', r - 1);
      add('block', 'Blocks within replications', r * (blocks - 1));
      add('A', 'Entries (adjusted for blocks)', v - 1, { error: 'E' });
      add('E', 'Intra-block error', v * r - v - r * blocks + 1, { isError: true });
      add('total', 'Total', v * r - 1);
      return rows;
    }
    if (spec.type === 'CROSS') { add('col', 'Animals', r - 1); add('row', 'Periods', t - 1); }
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
    if (spec.type === 'LSD' || spec.type === 'CROSS') { val.row = ss(p => p.row); val.col = ss(p => p.col); }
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
    if (spec.type === 'AUG' || spec.type === 'ALPHA') return []; // incomplete blocks are not simulated yet
    if (spec.type === 'CROSS') {
      return [{ id: 'ignoreAnimals', title: 'Each period treated as a new animal (animals left out)' },
        { id: 'ignorePeriods', title: 'Periods left out of the analysis' }];
    }
    const list = [];
    const blocked = spec.type === 'RBD' || spec.type === 'SPLIT_RBD';
    if (spec.type === 'SPLIT_RBD') list.push({ id: 'splitAsFactorial', title: 'Split plot analysed as an ordinary factorial RBD' });
    if (spec.type === 'SPLIT_CRD') list.push({ id: 'splitAsFactorial', title: 'Split plot analysed as an ordinary factorial CRD' });
    if (blocked && !spec.livestock && (spec.gradient === 'x' || spec.gradient === 'y')) list.push({ id: 'wrongBlocks', title: 'Blocks laid along the gradient instead of across it' });
    if (spec.type === 'RBD') list.push({ id: 'ignoreBlocks', title: 'Blocks left out of the analysis (analysed as CRD)' });
    if (spec.type === 'LSD') list.push({ id: 'ignoreColumns', title: 'Column blocking left out of the analysis (analysed as RBD)' });
    list.push({ id: 'pseudo', title: spec.livestock && spec.livestock.unit === 'pen' ? 'Animals in a pen counted as replicates' : 'Several samples per unit counted as replicates' });
    return list;
  }

  /* All standard deviations are in units of the unit-to-unit error SD. */
  function simulate(spec, scenarioId, opt) {
    const o = Object.assign({ nsim: 2000, gradient: 3, mainSD: 1, effect: 1.5, samples: 5, sampleSD: 1, animalSD: 2, alpha: 0.05, seed: 1 }, opt);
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
      if (spec.type === 'CROSS') {
        const animal = range(spec.r).map(() => normal(rand) * o.animalSD);
        plots.forEach((p, i) => { noise[i] += animal[p.col]; });
      }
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
          } else if (scenarioId === 'ignoreColumns' || scenarioId === 'ignoreAnimals') {
            wrong = ignore(right, ['col']);
          } else if (scenarioId === 'ignorePeriods') {
            wrong = ignore(right, ['row']);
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

  // ---------- how many replications ----------
  /* Upper 5% point (or alpha) of the F distribution, by bisection. */
  function fCrit(df1, df2, alpha) {
    let lo = 0, hi = 1;
    while (pF(hi, df1, df2) > alpha) hi *= 2;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (pF(mid, df1, df2) > alpha) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /* P(noncentral F > crit): a Poisson mixture of incomplete beta functions. */
  function ncfPower(crit, df1, df2, lambda) {
    const x = df1 * crit / (df1 * crit + df2), half = lambda / 2;
    const mode = Math.floor(half), reach = Math.ceil(10 * Math.sqrt(half + 1)) + 10;
    let total = 0;
    for (let j = Math.max(0, mode - reach); j <= mode + reach; j++) {
      const weight = half === 0 ? (j === 0 ? 1 : 0) : Math.exp(-half + j * Math.log(half) - lnGamma(j + 1));
      if (weight > 1e-15) total += weight * (1 - incBeta(df1 / 2 + j, df2 / 2, x));
    }
    return Math.min(1, total);
  }

  /* The comparisons a researcher can plan for. perRep: observations behind one
   * mean for each replication. varFactor: variance of a difference between two
   * means is varFactor × error variance / (perRep × replications). */
  function comparisons(spec) {
    const { na, nb } = dims(spec);
    const f = spec.factors;
    if (spec.type === 'AUG') {
      const b = spec.blocks, c = spec.checks;
      return [
        { id: 'lineCheck', label: 'A new line against a check', variance: n => (n + 1) * (c + 1) / (n * c) },
        { id: 'lines', label: 'Two new lines from different blocks', variance: () => 2 * (1 + 1 / c) },
        { id: 'checks', label: 'Two checks', variance: n => 2 / n }
      ].map(x => Object.assign(x, { errorKey: 'E', blocks: b }));
    }
    if (spec.type === 'ALPHA') {
      const v = na, s = v / spec.blockSize;
      // best possible average efficiency of a resolvable incomplete-block design
      const eff = r => (v - 1) * (r - 1) / ((v - 1) * (r - 1) + r * (s - 1));
      return [{ id: 'A', label: 'Two entries', errorKey: 'E', levels: v, variance: r => 2 / (r * eff(r)) }];
    }
    if (spec.type.startsWith('SPLIT')) {
      return [
        { id: 'B', label: `Two levels of ${f[1].name} (subplot factor)`, errorKey: 'Eb', levels: nb, variance: r => 2 / (r * na) },
        { id: 'A', label: `Two levels of ${f[0].name} (main-plot factor)`, errorKey: 'Ea', levels: na, variance: r => 2 / (r * nb), main: true },
        { id: 'BinA', label: `Two levels of ${f[1].name} at the same level of ${f[0].name}`, errorKey: 'Eb', variance: r => 2 / r }
      ];
    }
    if (nb === 1) return [{ id: 'A', label: `Two levels of ${f[0].name}`, errorKey: 'E', levels: na, variance: r => 2 / r }];
    return [
      { id: 'A', label: `Two levels of ${f[0].name}`, errorKey: 'E', levels: na, variance: r => 2 / (r * nb) },
      { id: 'B', label: `Two levels of ${f[1].name}`, errorKey: 'E', levels: nb, variance: r => 2 / (r * na) },
      { id: 'AB', label: 'Two particular combinations', errorKey: 'E', variance: r => 2 / r }
    ];
  }

  /* Replication numbers (blocks for augmented, animals for change-over) to try. */
  function repChoices(spec) {
    const { na, nb } = dims(spec);
    if (spec.type === 'LSD') return [spec.r];
    if (spec.type === 'AUG') return range(19).map(i => i + 2).filter(b => b <= na - spec.checks);
    if (spec.type === 'ALPHA') return [2, 3, 4];
    if (spec.type === 'CROSS') {
      const base = williams(na * nb).length, first = na * nb === 2 ? 4 : base;
      return range(48).map(i => i + 1).filter(n => n >= first && n % base === 0);
    }
    return range(49).map(i => i + 2);
  }

  /* o: {usual, diff, cv, cvMain, compare, target, minDf, alpha} */
  function planReps(spec, o) {
    const opt = Object.assign({ target: 0.8, minDf: 12, alpha: 0.05 }, o);
    if (!(opt.usual > 0 && opt.diff > 0 && opt.cv > 0)) return null;
    const list = comparisons(spec);
    const cmp = list.find(c => c.id === opt.compare) || list[0];
    const cv = cmp.main ? opt.cvMain : opt.cv;
    if (!(cv > 0)) return null;
    const sd = cv * opt.usual / 100;
    const rows = repChoices(spec).map(n => {
      const trial = Object.assign({}, spec, spec.type === 'AUG' ? { blocks: n } : { r: n });
      const df = anovaSkeleton(trial).find(x => x.key === cmp.errorKey).df;
      if (df < 1) return null;
      const se = sd * Math.sqrt(cmp.variance(n));
      const lambda = (opt.diff / se) ** 2;
      const t2 = fCrit(1, df, opt.alpha);
      return {
        n, df, se, cd: Math.sqrt(t2) * se,
        pair: ncfPower(t2, 1, df, lambda),
        // F test of the whole factor, when the two differ by diff and the rest lie midway
        overall: cmp.levels > 2 && spec.type !== 'AUG' && spec.type !== 'ALPHA' ? ncfPower(fCrit(cmp.levels - 1, df, opt.alpha), cmp.levels - 1, df, lambda) : null
      };
    }).filter(Boolean);
    const enough = rows.find(r => r.pair >= opt.target && r.df >= opt.minDf) || null;
    const power = rows.find(r => r.pair >= opt.target) || null;
    return { rows, compare: cmp, enough, power };
  }

  // ---------- text for the field kit ----------
  function methodsText(spec, seed, unit) {
    const { na, nb } = dims(spec);
    const f = spec.factors;
    const list = x => `${x.name} (${x.levels.length} levels: ${x.levels.join(', ')})`;
    if (spec.type === 'AUG') {
      return `${na - spec.checks} new lines were evaluated with ${spec.checks} check varieties (${f[0].levels.slice(0, spec.checks).join(', ')}) in an augmented block design with ${spec.blocks} blocks. Every block held all checks, each new line was grown in a single plot, and the order of entries within each block was randomised. The randomisation used seed ${seed}. Line values are to be adjusted for block effects estimated from the checks.`;
    }
    if (spec.type === 'ALPHA') {
      return `${na} entries (including ${spec.checks} checks) were evaluated in a resolvable alpha-lattice design with ${spec.r} replications, each divided into ${na / spec.blockSize} incomplete blocks of ${spec.blockSize} plots. Entries, blocks within replications and plots within blocks were randomised. The randomisation used seed ${seed}. Data are to be analysed with replications, blocks within replications and entries in the model, comparing entries by adjusted means.`;
    }
    if (spec.type === 'CROSS') {
      return `The experiment compared ${na * nb} treatments in a change-over design based on Williams squares, with ${spec.r} animals each receiving every treatment over ${na * nb} periods. Sequences were allocated to animals at random. The randomisation used seed ${seed}. An adequate washout or adaptation interval is to separate periods. Data are to be analysed with animals, periods and treatments as sources of variation.`;
    }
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

  const api = { rng, pF, recommend, designTitle, makeLayout, correctBlockDir, label, checkLayout, parseGrid, anovaSkeleton, anova, scenarios, simulate, fCrit, ncfPower, comparisons, planReps, williams, recommendLivestock, recommendBreeding, effectSize, headline, methodsText, dims };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DOE = api;
})(this);
