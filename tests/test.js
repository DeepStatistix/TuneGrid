// Run: node tests/test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const DOE = require('../js/core.js');

const lv = (p, n) => Array.from({ length: n }, (_, i) => p + (i + 1));
const A = n => ({ name: 'A', levels: lv('a', n) });
const B = n => ({ name: 'B', levels: lv('b', n) });
const ask = o => DOE.recommend(Object.assign({ factors: [A(4)], gradient: 'none', hard: -1, r: 4 }, o));

// recommendation rules
assert.strictEqual(ask({}).spec.type, 'CRD');
assert.strictEqual(ask({ gradient: 'x' }).spec.type, 'RBD');
assert.strictEqual(ask({ gradient: 'both' }).spec.type, 'LSD');
assert.strictEqual(ask({ factors: [A(3), B(4)], gradient: 'y', hard: 0 }).spec.type, 'SPLIT_RBD');
assert.strictEqual(ask({ factors: [A(3), B(4)], hard: 1 }).spec.type, 'SPLIT_CRD');
assert.strictEqual(ask({ factors: [A(3), B(4)], hard: 1 }).spec.factors[0].name, 'B');
assert.strictEqual(ask({ gradient: 'both', factors: [A(2)] }).ok, false);
assert.strictEqual(ask({ r: 1 }).ok, false);

const specs = [
  ask({}).spec,
  ask({ gradient: 'x' }).spec,
  ask({ gradient: 'y', factors: [A(3), B(2)] }).spec,
  ask({ gradient: 'both', factors: [A(5)] }).spec,
  ask({ gradient: 'x', factors: [A(3), B(4)], hard: 0, r: 3 }).spec,
  ask({ factors: [A(3), B(4)], hard: 0, r: 3 }).spec
];

// every generated layout passes its own checks, over many seeds
for (const spec of specs) {
  const { na, nb } = DOE.dims(spec);
  for (let seed = 1; seed <= 300; seed++) {
    const lay = DOE.makeLayout(spec, seed);
    assert.strictEqual(lay.plots.length, na * nb * spec.r);
    assert.strictEqual(new Set(lay.plots.map(p => `${p.row},${p.col}`)).size, lay.plots.length);
    const errors = DOE.checkLayout(lay.plots, spec.type, lay.blockDir, na, nb).filter(i => i.level === 'error');
    // chance patterns (identical order in every block) are legitimately flagged but must be rare
    if (errors.length) assert.ok(errors.every(e => /same order|sit together/.test(e.text)), `${spec.type} seed ${seed}: ${errors[0].text}`);
  }
}

// the checker catches planted faults
const check = (text, claim, dir) => {
  const g = DOE.parseGrid(text);
  assert.ok(g.ok, g.message);
  return DOE.checkLayout(g.plots, claim, dir, g.factors[0].levels.length, g.factors[1] ? g.factors[1].levels.length : 1)
    .map(i => i.text).join(' | ');
};
assert.match(check('T1,T2,T3\nT1,T2,T3\nT1,T2,T3', 'RBD', 'rows'), /same order/);
assert.match(check('T1,T1,T2\nT2,T3,T3', 'RBD', 'rows'), /not a complete block|every treatment exactly once/);
assert.match(check('T1,T1,T1\nT2,T2,T2\nT3,T3,T3', 'CRD', 'rows'), /not randomised/);
assert.match(check('A,B,C\nB,C,A\nC,B,A', 'LSD', 'rows'), /repeats a treatment/);
assert.strictEqual(check('A,B,C\nB,C,A\nC,A,B', 'LSD', 'rows'), '');
assert.match(check('a:1,a:2,a:3,b:2,b:1,b:3\nb:3,b:1,b:2,a:1,a:3,a:2\na:2,a:3,a:1,b:1,b:2,b:3', 'RBD', 'rows'), /looks like a split plot/);
assert.match(check('a:1,b:2,a:3,b:1\nb:3,a:2,b:4,a:4', 'SPLIT_RBD', 'rows'), /more than one level/);

// plain-language helpers
assert.strictEqual(DOE.effectSize(40, 6, 10), 1.5);
assert.strictEqual(DOE.effectSize(0, 6, 10), null);
const row = (key, fpWrong, powRight, powWrong) => ({ key, fpRight: 0.05, fpWrong, powRight, powWrong });
assert.strictEqual(DOE.headline([row('A', 0.34, 0.2, 0.7), row('B', 0.01, 0.85, 0.6)]).kind, 'falseAlarm');
assert.strictEqual(DOE.headline([row('A', 0.05, 0.9, 0.85), row('B', 0.05, 0.85, 0.5)]).row.key, 'B');
assert.strictEqual(DOE.headline([row('A', 0.05, 0.8, 0.79)]).kind, 'small');

assert.strictEqual(DOE.headline([row('A', 0.05, 0.9, 0.7), row('AB', 0.05, 0.7, 0.3)]).row.key, 'A');

// F distribution against known 5% points
for (const [F, d1, d2] of [[4.9646, 1, 10], [3.0984, 3, 20], [2.6030, 5, 25]]) {
  assert.ok(Math.abs(DOE.pF(F, d1, d2) - 0.05) < 1e-4, `pF(${F},${d1},${d2}) = ${DOE.pF(F, d1, d2)}`);
}

// degrees of freedom always add up
for (const spec of specs) {
  const rows = DOE.anovaSkeleton(spec);
  assert.strictEqual(rows.slice(0, -1).reduce((s, r) => s + r.df, 0), rows[rows.length - 1].df, spec.type);
}

// simulation: a correct analysis holds close to the 5% level
for (const spec of specs) {
  for (const sc of DOE.scenarios(spec)) {
    for (const row of DOE.simulate(spec, sc.id, { nsim: 4000, seed: 7 })) {
      console.log(spec.type.padEnd(10), sc.id.padEnd(17), row.key.padEnd(3),
        'false alarm', row.fpRight.toFixed(3), '/', row.fpWrong.toFixed(3),
        ' power', row.powRight.toFixed(3), '/', row.powWrong.toFixed(3));
      assert.ok(row.fpRight > 0.03 && row.fpRight < 0.07, `${spec.type} ${sc.id} ${row.key}: ${row.fpRight}`);
    }
  }
}

// ---- livestock ----
for (let t = 2; t <= 6; t++) {
  const w = DOE.williams(t);
  assert.strictEqual(w.length, t % 2 ? 2 * t : t);
  const follows = {}, inPeriod = {};
  w.forEach(q => {
    assert.strictEqual(new Set(q).size, t);
    q.forEach((v, i) => { inPeriod[`${i},${v}`] = (inPeriod[`${i},${v}`] || 0) + 1; if (i) follows[`${q[i - 1]},${v}`] = (follows[`${q[i - 1]},${v}`] || 0) + 1; });
  });
  assert.strictEqual(Object.keys(follows).length, t * (t - 1), `williams ${t}`);
  assert.strictEqual(new Set(Object.values(follows)).size, 1, `williams ${t} carry-over balance`);
  assert.strictEqual(new Set(Object.values(inPeriod)).size, 1);
}
const stock = o => DOE.recommendLivestock(Object.assign({ factors: [A(3)], unitType: 'animal', differ: 'none', repeatable: false, animals: 12, r: 5 }, o));
assert.strictEqual(stock({}).spec.type, 'CRD');
assert.strictEqual(stock({ differ: 'litter' }).spec.type, 'RBD');
assert.strictEqual(stock({ unitType: 'pen' }).spec.livestock.unit, 'pen');
assert.ok(!DOE.scenarios(stock({ differ: 'weight' }).spec).some(x => x.id === 'wrongBlocks'));
for (const t of [2, 3, 4, 5]) {
  const spec = stock({ factors: [A(t)], repeatable: true, animals: 10 }).spec;
  assert.strictEqual(spec.type, 'CROSS');
  const rows = DOE.anovaSkeleton(spec);
  assert.strictEqual(rows.find(r => r.isError).df, (spec.r - 2) * (t - 1));
  for (let seed = 1; seed <= 100; seed++) {
    const lay = DOE.makeLayout(spec, seed);
    assert.deepStrictEqual(DOE.checkLayout(lay.plots, 'CROSS', 'rows', t, 1), [], `crossover t=${t} seed ${seed}`);
  }
  for (const sc of DOE.scenarios(spec)) {
    for (const r of DOE.simulate(spec, sc.id, { nsim: 4000, seed: 5 })) assert.ok(r.fpRight > 0.03 && r.fpRight < 0.07, `CROSS ${t} ${sc.id}: ${r.fpRight}`);
  }
}
assert.match(check('A,B,C\nB,C,A\nC,A,B', 'CROSS', 'rows'), /follow one another/);
assert.match(check('A,B\nA,B', 'CROSS', 'rows'), /does not receive every treatment/);

// ---- breeding ----
const breed = o => DOE.recommendBreeding(Object.assign({ lines: 30, checks: ['C1', 'C2', 'C3'], replicated: false, blocks: 7, blockSize: 5, r: 2, gradient: 'x' }, o));
{
  const spec = breed({}).spec;
  assert.strictEqual(spec.type, 'AUG');
  const rows = DOE.anovaSkeleton(spec);
  assert.strictEqual(rows.slice(0, -1).reduce((s, r) => s + r.df, 0), rows[rows.length - 1].df);
  const lay = DOE.makeLayout(spec, 3);
  assert.strictEqual(lay.plots.length, 7 * 3 + 30);
  lay.plots.checks = 3;
  assert.deepStrictEqual(DOE.checkLayout(lay.plots, 'AUG', lay.blockDir, 33, 1), []);
}
assert.match(breed({ replicated: true, lines: 20, blockSize: 5 }).message, /cannot be split/);
for (const [v, k, r] of [[25, 5, 2], [25, 5, 3], [30, 5, 3], [36, 4, 3], [48, 6, 2], [120, 10, 4], [20, 5, 3]]) {
  const rec = breed({ replicated: true, lines: v - 2, checks: ['C1', 'C2'], blockSize: k, r });
  assert.ok(rec.ok, rec.message);
  const rows = DOE.anovaSkeleton(rec.spec);
  assert.strictEqual(rows.slice(0, -1).reduce((s, x) => s + x.df, 0), v * r - 1);
  const lay = DOE.makeLayout(rec.spec, 9);
  lay.plots.expectedMax = rec.spec.array.max || 1;
  assert.deepStrictEqual(DOE.checkLayout(lay.plots, 'ALPHA', lay.blockDir, v, 1), [], `alpha ${v}/${k}/${r}`);
  console.log(`alpha v=${v} k=${k} r=${r}: a pair meets at most ${rec.spec.array.max || 1} time(s)`);
}

// ---- strip plot and split-split plot ----
const C3 = n => ({ name: 'C', levels: lv('c', n) });
const strip = ask({ factors: [A(4), B(3)], gradient: 'x', hard: 2, r: 4 }).spec;
const ssplit = ask({ factors: [A(3), B(2), C3(3)], gradient: 'y', r: 3 }).spec;
assert.strictEqual(strip.type, 'STRIP');
assert.strictEqual(ssplit.type, 'SSPLIT');
assert.strictEqual(ask({ factors: [A(3), B(2), C3(3)], gradient: 'both' }).ok, false);
for (const spec of [strip, ssplit, Object.assign({}, strip, { factors: [A(3), B(5)] })]) {
  const { na, nb, nc } = DOE.dims(spec);
  const rows = DOE.anovaSkeleton(spec);
  assert.strictEqual(rows.slice(0, -1).reduce((s, r) => s + r.df, 0), na * nb * nc * spec.r - 1);
  for (const dir of ['columns', 'rows']) for (let seed = 1; seed <= 100; seed++) {
    const lay = DOE.makeLayout(spec, seed, dir);
    assert.strictEqual(lay.plots.length, na * nb * nc * spec.r);
    assert.strictEqual(new Set(lay.plots.map(p => `${p.row},${p.col}`)).size, lay.plots.length);
    // a block occupies its own band of the field
    for (const p of lay.plots) assert.strictEqual(Math.floor((dir === 'columns' ? p.col : p.row) / lay.span), p.block);
    assert.deepStrictEqual(DOE.checkLayout(lay.plots, spec.type, dir, na, nb), [], `${spec.type} seed ${seed}`);
    // strips of one factor are straight lines crossing those of the other
    if (spec.type === 'STRIP') for (const key of ['sa', 'sb']) {
      const g = lay.plots.filter(p => p[key] === 0);
      assert.ok(new Set(g.map(p => p.row)).size === 1 || new Set(g.map(p => p.col)).size === 1);
    }
  }
  const bad = DOE.makeLayout(spec, 5);
  const p = bad.plots[0], q = bad.plots.find(x => x.a !== p.a);
  [p.a, p.b, p.c, q.a, q.b, q.c] = [q.a, q.b, q.c, p.a, p.b, p.c];
  assert.ok(DOE.checkLayout(bad.plots, spec.type, bad.blockDir, na, nb).length > 0);
}
for (const spec of [strip, ssplit]) {
  for (const sc of DOE.scenarios(spec)) {
    for (const row of DOE.simulate(spec, sc.id, { nsim: 4000, seed: 3 })) {
      console.log(spec.type.padEnd(7), sc.id.padEnd(17), row.key, 'false alarm', row.fpRight.toFixed(3), '/', row.fpWrong.toFixed(3), ' power', row.powRight.toFixed(3), '/', row.powWrong.toFixed(3));
      assert.ok(row.fpRight > 0.03 && row.fpRight < 0.07, `${spec.type} ${sc.id} ${row.key}: ${row.fpRight}`);
    }
  }
}
specs.push(strip, ssplit);

// with no gradient, turning the blocks changes nothing, so both analyses must agree
for (const spec of [strip, ssplit, ask({ factors: [A(3), B(4)], gradient: 'x', hard: 0, r: 4 }).spec]) {
  for (const row of DOE.simulate(spec, 'wrongBlocks', { nsim: 4000, seed: 7, gradient: 0 })) {
    assert.ok(Math.abs(row.powRight - row.powWrong) < 0.03, `${spec.type} ${row.key}: ${row.powRight} / ${row.powWrong}`);
  }
}

// ---- replication calculator ----
assert.ok(Math.abs(DOE.fCrit(1, 10, 0.05) - 4.9646) < 1e-3);
assert.ok(Math.abs(DOE.ncfPower(DOE.fCrit(3, 20, 0.05), 3, 20, 0) - 0.05) < 1e-9);
const want = { usual: 40, diff: 6, cv: 10, cvMain: 15, cvSub: 12, compare: 'A' };
const powerCases = [];
for (const spec of specs.concat([breed({}).spec, breed({ replicated: true, lines: 22, checks: ['C1', 'C2'], blockSize: 4 }).spec])) {
  for (const c of DOE.comparisons(spec)) {
    const plan = DOE.planReps(spec, Object.assign({}, want, { compare: c.id }));
    assert.ok(plan.rows.length > 0, spec.type);
    plan.rows.forEach((r, i) => {
      if (i) assert.ok(r.pair >= plan.rows[i - 1].pair - 1e-9, `${spec.type} ${c.id}: power must not fall with replication`);
      assert.ok(r.pair > 0 && r.pair <= 1);
    });
    if (plan.enough) assert.ok(plan.enough.pair >= 0.8 && plan.enough.df >= 12);
    for (const r of plan.rows.slice(0, 5)) powerCases.push({ df: r.df, se: r.se, diff: want.diff, pair: r.pair, cd: r.cd, overall: r.overall, levels: c.levels || null });
  }
}
assert.strictEqual(DOE.planReps(specs[0], { usual: 0, diff: 1, cv: 10 }), null);
if (process.argv[3]) fs.writeFileSync(path.resolve(process.argv[3]), JSON.stringify(powerCases));

// export one data set per design for the independent statsmodels cross-check
specs.push(stock({ factors: [A(4)], repeatable: true, animals: 8 }).spec);
const out = specs.map((spec, k) => {
  const lay = DOE.makeLayout(spec, 11 + k);
  const rand = DOE.rng(100 + k);
  const y = lay.plots.map(p => 10 + p.a + 0.5 * p.b + 0.3 * p.row + 4 * rand());
  return { type: spec.type, plots: lay.plots, y, table: DOE.anova(y, lay.plots, spec) };
});
if (process.argv[2]) fs.writeFileSync(path.resolve(process.argv[2]), JSON.stringify(out));
console.log('All tests passed.');
