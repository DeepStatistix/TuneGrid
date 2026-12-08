"""Compare the JavaScript ANOVA with statsmodels.

Run: node tests/test.js anova.json && python tests/crosscheck.py anova.json
"""
import json
import sys

import pandas as pd
import statsmodels.formula.api as smf
from scipy import stats
from statsmodels.stats.anova import anova_lm


def compare(case):
    d = pd.DataFrame(case["plots"])
    d["y"] = case["y"]
    kind = case["type"]
    two = d["b"].nunique() > 1
    trt = "C(a)*C(b)" if two else "C(a)"
    ours = {r["key"]: r for r in case["table"]}
    formula = {
        "CRD": f"y ~ {trt}",
        "RBD": f"y ~ C(block) + {trt}",
        "LSD": f"y ~ C(row) + C(col) + {trt}",
        "CROSS": f"y ~ C(col) + C(row) + {trt}",
        "STRIP": "y ~ C(block) + C(a) + C(block):C(a) + C(b) + C(block):C(b) + C(a):C(b)",
        "SSPLIT": ("y ~ C(block) + C(a) + C(block):C(a) + C(b) + C(a):C(b) + C(block):C(a):C(b)"
                   " + C(c) + C(a):C(c) + C(b):C(c) + C(a):C(b):C(c)"),
        # whole-plot error is the block-by-A (or main-plot) variation
        "SPLIT_RBD": "y ~ C(block) + C(a) + C(block):C(a) + C(b) + C(a):C(b)",
        # B and the interaction are orthogonal to main plots, so the factorial fit gives them
        "SPLIT_CRD": f"y ~ {trt}",
    }[kind]
    t = anova_lm(smf.ols(formula, d).fit(), typ=1)
    names = {"A": "C(a)", "B": "C(b)", "AB": "C(a):C(b)", "block": "C(block)",
             "row": "C(row)", "col": "C(col)"}
    names.update(C="C(c)", AC="C(a):C(c)", BC="C(b):C(c)", ABC="C(a):C(b):C(c)")
    if kind == "STRIP":
        names.update(Ea="C(block):C(a)", Eb="C(block):C(b)", Ec="Residual")
    elif kind == "SSPLIT":
        names.update(Ea="C(block):C(a)", Eb="C(block):C(a):C(b)", Ec="Residual")
    elif kind == "SPLIT_RBD":
        names.update(Ea="C(block):C(a)", Eb="Residual")
    elif kind == "SPLIT_CRD":
        pass  # both errors are computed from separate models below
    else:
        names["E"] = "Residual"

    checked = 0
    for key, row in ours.items():
        if key == "total":
            continue
        if kind == "SPLIT_CRD" and key in ("Ea", "Eb"):
            # residual and explained SS stay correct in rank-deficient fits
            if key == "Ea":
                ss = (smf.ols("y ~ C(main)", d).fit().ess
                      - smf.ols("y ~ C(a)", d).fit().ess)
            else:
                ss = smf.ols("y ~ C(main) + C(a):C(b)", d).fit().ssr
        else:
            ss = t.loc[names[key], "sum_sq"]
            assert round(t.loc[names[key], "df"]) == row["df"], (kind, key, "df")
        assert abs(ss - row["ss"]) < 1e-6, (kind, key, ss, row["ss"])
        if "p" in row:
            err = ours[row["error"]]
            p = stats.f.sf(row["ms"] / err["ms"], row["df"], err["df"])
            assert abs(p - row["p"]) < 1e-8, (kind, key, "p")
        checked += 1
    print(f"{kind:10s} {checked} sums of squares agree")


for c in json.load(open(sys.argv[1])):
    compare(c)
print("Cross-check passed.")
