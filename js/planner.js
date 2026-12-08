/* "How many replications do I need?" screen. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fire = () => $('form').dispatchEvent(new Event('input', { bubbles: true }));
  const chance = v => (v > 0.995 ? 'over 99' : v < 0.005 ? 'under 1' : String(Math.round(100 * v)));
  const num = v => Number(v.toPrecision(3)).toString();
  const FORM_LIMIT = { AUG: 20, CROSS: 48, ALPHA: 4 };

  /* What is being chosen, in the words of this design. */
  function words(spec) {
    if (spec.type === 'AUG') return { one: 'block', many: 'blocks', input: 'brBlocks' };
    if (spec.type === 'CROSS') return { one: 'animal', many: 'animals', input: 'lsAnimals' };
    const l = spec.livestock;
    if (l) return { one: `${l.unit} per treatment`, many: `${l.unit}s per treatment`, input: 'reps' };
    return { one: 'replication', many: 'replications', input: 'reps' };
  }

  let spec = null;

  function open() {
    spec = DOEView.spec();
    if (!spec) return;
    const w = words(spec);
    $('ptitle').textContent = `How many ${w.many.replace(' per treatment', '')} do I need?`;
    $('pcompare').innerHTML = DOE.comparisons(spec).map(c => `<option value="${c.id}">${esc(c.label)}</option>`).join('');
    // start from whatever was typed on the cost screen
    $('pusual').value = $('usual').value;
    $('pdiff').value = $('diff').value;
    $('pcv').value = $('cv').value;
    DOEView.showTab('plan');
    window.scrollTo(0, 0);
    draw();
  }

  function draw() {
    const cmp = DOE.comparisons(spec).find(c => c.id === $('pcompare').value);
    const key = cmp.cvKey || 'cv';
    const usual = spec.type.startsWith('SPLIT') ? 'Usual CV% of the subplot error (b)'
      : spec.type === 'CROSS' ? 'Usual CV% within the same animal'
        : spec.livestock && spec.livestock.unit === 'pen' ? 'Usual CV% between pen means' : 'Usual CV% in trials like yours';
    $('pcvlabel').textContent = key === 'cv' ? cmp.cvLabel || usual : usual;
    $('pcvmainlabel').textContent = cmp.cvLabel || 'Usual CV% of the main-plot error (a)';
    $('pcvsublabel').textContent = cmp.cvLabel || 'Usual CV% of error (b)';
    for (const [id, k] of [['pcv', 'cv'], ['pcvmain', 'cvMain'], ['pcvsub', 'cvSub']]) $(id).closest('label').style.display = key === k ? '' : 'none';

    const target = Number($('ptarget').value);
    const plan = DOE.planReps(spec, {
      usual: Number($('pusual').value), diff: Number($('pdiff').value), cv: Number($('pcv').value),
      cvMain: Number($('pcvmain').value), cvSub: Number($('pcvsub').value), compare: $('pcompare').value, target
    });
    if (!plan) {
      $('panswer').innerHTML = '<div class="msg error">✖ Enter numbers above zero for the usual value, the difference and the CV%.</div>';
      $('ptable').innerHTML = '';
      return;
    }
    const w = words(spec);
    const name = n => `${n} ${n === 1 ? w.one : w.many}`;
    const diff = $('pdiff').value, goal = Math.round(100 * target);
    const limit = FORM_LIMIT[spec.type] || 10;
    const best = plan.enough;
    const current = spec.type === 'AUG' ? spec.blocks : spec.r;
    const now = plan.rows.find(r => r.n === current);
    let text = '', apply = '';

    if (spec.type === 'AUG') {
      text = `<p class="eyebrow">${esc(plan.compare.label)}</p>` +
        (now ? `<p class="answer">With <b>${name(current)}</b>, a difference of ${esc(diff)} is found about <b>${chance(now.pair)} times in 100</b>.</p>` +
          `<p>Two values must differ by at least <b>${num(now.cd)}</b> (the critical difference) to be called different.</p>` : '');
      if (best) { text += `<p>For ${goal} in 100 with at least 12 error df, use <b>${name(best.n)}</b>.</p>`; apply = best.n; } else {
        text += '<div class="msg warn">▲ Adding blocks cannot reach your target. Each new line still has one plot, so screen with this design and then test the best lines with replication.</div>';
      }
    } else if (spec.type === 'LSD') {
      const r = plan.rows[0];
      text = `<p class="answer">A Latin square of this size fixes the replications at <b>${r.n}</b>. A difference of ${esc(diff)} is then found about <b>${chance(r.pair)} times in 100</b>.</p>` +
        (r.pair < target ? '<div class="msg warn">▲ That is below your target. Repeat the square, or reduce the variation. Repeated squares are not built by this tool yet.</div>' : '');
    } else if (best) {
      text = `<p class="eyebrow">Answer</p><p class="answer">Use at least <b>${name(best.n)}</b>.</p>` +
        `<p>A true difference of ${esc(diff)} between the two is then found about <b>${chance(best.pair)} times in 100</b>, with ${best.df} error degrees of freedom.</p>`;
      if (plan.power && plan.power.n < best.n) text += `<p class="hint">${name(plan.power.n)} would already reach ${goal} in 100, but leaves only ${plan.power.df} error df. The extra is for a stable estimate of error (at least 12 df).</p>`;
      if (best.n > limit) text += `<div class="msg warn">▲ This is more than the ${limit} this tool lays out. Consider reducing variation (better blocking, larger units) or accepting a larger difference.</div>`;
      else apply = best.n;
    } else {
      const top = plan.rows[plan.rows.length - 1];
      text = `<div class="msg error">✖ Even ${name(top.n)} give only ${chance(top.pair)} in 100. This difference is too small to detect with this much variation. Reduce the variation, accept a larger difference, or use a different design.</div>`;
    }
    if (best && apply && now && current !== apply) text += `<p class="hint">Your present choice of ${name(current)} gives about ${chance(now.pair)} in 100.</p>`;
    if (apply && apply !== current) text += `<p><button type="button" class="primary" id="papply" data-n="${apply}">Use ${name(apply)} in my design</button></p>`;
    else if (apply) text += '<div class="msg good">✔ Your design already uses this number.</div>';
    $('panswer').innerHTML = text;

    // a window of choices around the answer
    const at = plan.rows.indexOf(best || now || plan.rows[plan.rows.length - 1]);
    const from = Math.max(0, Math.min(at - 5, plan.rows.length - 8));
    const shown = plan.rows.slice(from, Math.max(from + 8, at + 3));
    const overall = shown.some(r => r.overall !== null);
    $('ptable').innerHTML = `<table><tr><th>${w.many}</th><th>Error df</th><th>Critical difference</th><th>Chance of finding ${esc(diff)}</th>${overall ? '<th>Overall F test</th>' : ''}</tr>` +
      shown.map(r => `<tr class="${best && r.n === best.n ? 'pick' : ''}"><td>${r.n}${r.n === current ? ' (now)' : ''}</td><td>${r.df}</td><td>${num(r.cd)}</td>` +
        `<td><div class="meter"><span><i style="width:${100 * r.pair}%"></i><u style="left:${goal}%"></u></span>${(100 * r.pair).toFixed(0)}%</div></td>` +
        `${overall ? `<td>${r.overall === null ? '' : `${(100 * r.overall).toFixed(0)}%`}</td>` : ''}</tr>`).join('') + '</table>';

    const notes = ['Chances are for one planned comparison at the 5% level, calculated from the F distribution. With many pairs compared, some will look different by luck.'];
    if (overall) notes.push('“Overall F test” is the chance the ANOVA is significant when these two levels differ by that much and the others lie midway.');
    if (spec.type === 'ALPHA') notes.push('For the alpha-lattice this is the best case: it assumes the highest efficiency such a design can reach, so real precision is somewhat lower.');
    notes.push('The answer is only as good as the CV%. Take it from earlier trials with the same crop or animal, trait and site, and if unsure try a larger value.');
    $('pnotes').innerHTML = notes.map(n => `<li>${n}</li>`).join('');
  }

  $('advice').addEventListener('click', e => { if (e.target.closest('#openplan')) open(); });
  $('pback').onclick = () => DOEView.showTab('describe');
  ['pusual', 'pdiff', 'pcv', 'pcvmain', 'pcvsub', 'pcompare', 'ptarget'].forEach(id => $(id).addEventListener('input', draw));
  $('panswer').addEventListener('click', e => {
    const b = e.target.closest('#papply');
    if (!b) return;
    $(words(spec).input).value = b.dataset.n;
    fire();
    DOEView.showTab('describe');
    window.scrollTo(0, 0);
  });
})();
