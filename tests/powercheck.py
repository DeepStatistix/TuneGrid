"""Compare the replication calculator with scipy.

Run: node tests/test.js anova.json power.json && python tests/powercheck.py power.json
"""
import json
import sys

from scipy import stats

cases = json.load(open(sys.argv[1]))
for c in cases:
    lam = (c["diff"] / c["se"]) ** 2
    t = stats.t.ppf(0.975, c["df"])
    assert abs(c["cd"] - t * c["se"]) < 1e-6, c
    assert abs(c["pair"] - stats.ncf.sf(t * t, 1, c["df"], lam)) < 1e-6, c
    if c["overall"] is not None:
        d1 = c["levels"] - 1
        crit = stats.f.ppf(0.95, d1, c["df"])
        assert abs(c["overall"] - stats.ncf.sf(crit, d1, c["df"], lam)) < 1e-6, c
print(f"{len(cases)} power and CD values agree with scipy.")
