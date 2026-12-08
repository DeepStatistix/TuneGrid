# DesignLab: a Design of Experiments guide (prototype)

A browser tool that takes a researcher from their situation to a correct experimental layout.

Open `index.html` in a browser. There is nothing to install, and it works offline.

## What it does

1. **Your situation**: asks about factors, units, gradients and hard-to-apply factors, then recommends a design and says why.
2. **Layout**: draws the randomised layout with the gradient. Rotate the blocks or drag units to see which rules break.
3. **Check my layout**: paste a layout and the name you gave it; structural faults are listed.
4. **Field kit**: data sheet (CSV), field plan (SVG), labels, ANOVA skeleton and a methods paragraph.

**What does this cost me?** opens from a warning (or from the buttons under the layout). It simulates
trials like the user's and answers in "so many of 100 researchers". Optional inputs are the usual value,
the difference that matters and CV%. Sliders and full charts are under *Advanced*.

## Scope

CRD, RBD, Latin square, two-factor factorial and split plot, with balanced replication.
Not yet covered: strip plot, split-split plot, incomplete blocks and lattices, augmented designs,
pooled (multi-location or multi-season) analysis, more than two factors.

## Layout of the code

| File | Content |
|---|---|
| `js/core.js` | design rules, randomisation, layout checks, ANOVA, simulation |
| `js/app.js` | page behaviour and drawing |
| `js/ui.js` | opening screen, design gallery, picture tiles, theme |
| `tests/test.js` | rules, layouts, checker, degrees of freedom, simulated type I error |
| `tests/crosscheck.py` | ANOVA compared with `statsmodels` |

## Tests

```
node tests/test.js anova.json
python tests/crosscheck.py anova.json
```

## Before real use

The recommendation rules and wording need review by a statistician. The layout checker judges
structure only; it cannot tell how treatments were actually randomised or applied.
