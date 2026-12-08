# TuneGrid: a Design of Experiments guide (prototype)

A browser tool that takes a researcher from their situation to a correct experimental layout.

Try it online: https://deepstatistix.github.io/TuneGrid/

Or open `index.html` in a browser. There is nothing to install, and it works offline.

## What it does

1. **Your situation**: asks about factors, units, gradients and hard-to-apply factors, then recommends a design and says why.
2. **Layout**: draws the randomised layout with the gradient. Rotate the blocks or drag units to see which rules break.
3. **Check my layout**: paste a layout and the name you gave it; structural faults are listed.
4. **Field kit**: data sheet (CSV), field plan (SVG), labels, ANOVA skeleton and a methods paragraph.

**How many replications do I need?** opens from the recommendation. From the usual value, the difference
worth detecting and CV% it gives replications (blocks for augmented, animals for change-over), error df,
critical difference and the chance of detection, and can apply the number to the design.

**What does this cost me?** opens from a warning (or from the buttons under the layout). It simulates
trials like the user's and answers in "so many of 100 researchers". Optional inputs are the usual value,
the difference that matters and CV%. Sliders and full charts are under *Advanced*.

## Scope

- Field, greenhouse, lab: CRD, RBD, Latin square, two-factor factorial, split plot, strip plot, split-split plot.
- Livestock: animal or pen as the unit, blocking by weight or litter, Williams change-over designs.
- Breeding: augmented block design, alpha-lattice (generating array found by search).

The cost simulation and layout checker do not yet cover everything: there is no simulation for augmented
or alpha-lattice designs, and pasted breeding layouts cannot be checked.

Not yet covered: three-factor factorial, square lattice, row-column and p-rep designs, mating designs,
repeated measures, pooled (multi-location or multi-season) analysis, more than two factors.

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

Power and critical differences against `scipy`:

```
node tests/test.js anova.json power.json
python tests/powercheck.py power.json
```

## Before real use

The recommendation rules and wording need review by a statistician. The layout checker judges
structure only; it cannot tell how treatments were actually randomised or applied.

## Citing TuneGrid

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24979231.svg)](https://doi.org/10.5281/zenodo.24979231)

If you use TuneGrid in teaching or research, please cite it:

> Gul, A. (2026). *TuneGrid: an interactive guide to choosing, laying out and checking experimental designs* [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.24979231

The DOI above always points to the latest version; version 1.0 has its own DOI, [10.5281/zenodo.24979232](https://doi.org/10.5281/zenodo.24979232). Details are also in [CITATION.cff](CITATION.cff). On GitHub, "Cite this repository" on the right of the repository page gives the reference in APA or BibTeX.

## Licence

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Aqib Gul.
