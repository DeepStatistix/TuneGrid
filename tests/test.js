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

// export one data set per design for the independent statsmodels cross-check
const out = specs.map((spec, k) => {
  const lay = DOE.makeLayout(spec, 11 + k);
  const rand = DOE.rng(100 + k);
  const y = lay.plots.map(p => 10 + p.a + 0.5 * p.b + 0.3 * p.row + 4 * rand());
  return { type: spec.type, plots: lay.plots, y, table: DOE.anova(y, lay.plots, spec) };
});
if (process.argv[2]) fs.writeFileSync(path.resolve(process.argv[2]), JSON.stringify(out));
console.log('All tests passed.');
