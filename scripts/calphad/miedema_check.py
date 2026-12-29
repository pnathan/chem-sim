"""Check the Miedema estimate against ASSESSED binary liquids in the scratch TDB files.

For every pair among the Miedema elements that a TDB assesses as L(LIQUID,A,B;v):
  assessed  H_mix(x=0.5, T) = 0.25 * (L0(T) - T dL0/dT)      (kJ/mol of atoms)
  miedema   dH_chem(x=0.5) liquid (miedema.py)                  (kJ/mol of atoms)
At x = 0.5 only the v = 0 term survives in the Redlich-Kister sum (every v >= 1 term carries
(x_A - x_B)^v = 0), so only L0 is needed.

Output: printed summary, and miedema_check.json next to this script.
Run with: /tmp/claude-0/s/455374447881/scratchpad/pcenv/bin/python scripts/calphad/miedema_check.py
"""

import json
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import miedema  # noqa: E402

TDB_DIR = "/tmp/claude-0/s/455374447881/scratchpad/tdb"
# Priority order when a pair is assessed in more than one file.
TDB_FILES = ["mc_fe_v2062.tdb", "mc_al_v2037.tdb", "mc_ni_v2036.tdb", "solder.tdb"]
T_EVAL = 1800.0  # K, a typical liquid temperature for these alloys
OUT_JSON = os.path.join(os.path.dirname(os.path.abspath(__file__)), "miedema_check.json")

ELEMS = set(miedema.ELEMENTS)
ALLOWED_TOKENS = re.compile(r"\b(T|t|log|exp)\b|[0-9.]+(?:[eE][+-]?\d+)?")
PARAM_RE = re.compile(
    r"^(?:PARAMETER|PARA)\s+L\(\s*LIQUID\s*,\s*([A-Z]+)\s*,\s*([A-Z]+)\s*;\s*(\d+)\s*\)\s*(.*)$",
    re.I)


def strip_comments(text):
    out = []
    for line in text.splitlines():
        if line.lstrip().startswith("$"):
            continue
        out.append(re.sub(r"\$.*$", "", line))
    return "\n".join(out)


def parse_body(body):
    """Return list of (T_lo, T_hi or None, expr) ranges from a TDB parameter body."""
    segs = body.split(";")
    m0 = re.match(r"^\s*([\d.]+)\s+(.*)$", segs[0], re.S)
    if not m0:
        return []
    lo, expr = float(m0.group(1)), m0.group(2).strip()
    ranges = []
    for seg in segs[1:]:
        m2 = re.match(r"^\s*,*\s*([\d.]+)?\s*,*\s*([YN])\b\s*(.*)$", seg, re.S)
        if not m2:
            break
        hi = float(m2.group(1)) if m2.group(1) else None
        ranges.append((lo, hi, expr))
        if m2.group(2).upper() == "N":
            return ranges
        lo, expr = hi, m2.group(3).strip()
    else:
        # no terminating N flag: keep what we have
        pass
    if not ranges:
        ranges.append((lo, None, expr))
    return ranges


def make_fn(expr):
    if not expr:
        return None
    leftover = ALLOWED_TOKENS.sub("", re.sub(r"\bLN\(", "log(", expr, flags=re.I))
    leftover = re.sub(r"[\s+\-*/()^]|\*\*", "", leftover)
    if leftover:
        raise ValueError("unsupported token in expression: %r" % expr)
    py = expr.replace("^", "**")
    py = re.sub(r"\bLN\(", "log(", py, flags=re.I)
    py = re.sub(r"\bEXP\(", "exp(", py, flags=re.I)
    code = compile(py, "<tdb>", "eval")
    return lambda T: eval(code, {"__builtins__": {}}, {"T": T, "log": math.log, "exp": math.exp})


def parse_file(path):
    """Return {(A, B): (ranges_with_functions)} for L(LIQUID,A,B;0) only (order 0)."""
    with open(path, encoding="utf-8", errors="replace") as fh:
        text = strip_comments(fh.read())
    out = {}
    for stmt in text.split("!"):
        stmt = " ".join(stmt.split())
        m = PARAM_RE.match(stmt)
        if not m:
            continue
        a, b, order, body = m.group(1).upper(), m.group(2).upper(), int(m.group(3)), m.group(4)
        if order != 0 or a not in ELEMS or b not in ELEMS or a == b:
            continue
        key = tuple(sorted((a, b)))
        if key in out:
            continue
        try:
            ranges = [(lo, hi, make_fn(expr)) for lo, hi, expr in parse_body(body)]
        except (ValueError, SyntaxError) as exc:
            print("  skipped %s-%s in %s: %s" % (a, b, os.path.basename(path), exc))
            continue
        ranges = [r for r in ranges if r[2] is not None]
        if ranges:
            out[key] = ranges
    return out


def eval_L(ranges, T):
    for lo, hi, fn in ranges:
        if T >= lo and (hi is None or T <= hi):
            return fn(T)
    return None


def H_mix_half(ranges, T):
    """H(x=0.5) = 0.25 * (L0 - T dL0/dT), in J/mol of atoms, central difference for dL/dT."""
    L = eval_L(ranges, T)
    if L is None:
        return None
    h = 0.5
    Lp, Lm = eval_L(ranges, T + h), eval_L(ranges, T - h)
    if Lp is None or Lm is None:
        return None
    dL = (Lp - Lm) / (2 * h)
    return 0.25 * (L - T * dL)


def main():
    assessed = {}
    for fname in TDB_FILES:
        path = os.path.join(TDB_DIR, fname)
        parsed = parse_file(path)
        print("%-18s L(LIQUID) order-0 pairs among Miedema elements: %d" % (fname, len(parsed)))
        for key, ranges in parsed.items():
            if key not in assessed:
                assessed[key] = (fname, ranges)

    rows = []
    for key in sorted(assessed):
        a, b = key
        fname, ranges = assessed[key]
        H_J = H_mix_half(ranges, T_EVAL)
        if H_J is None:
            continue
        A_kJ = H_J / 1000.0
        M_kJ = miedema.dH_chem(a, b, 0.5, liquid=True)
        err = M_kJ - A_kJ
        both = abs(A_kJ) > 1e-9 and abs(M_kJ) > 1e-9
        rows.append(dict(
            pair="%s-%s" % (a, b), source=fname,
            assessed_kJ=round(A_kJ, 3), miedema_kJ=round(M_kJ, 3),
            error_kJ=round(err, 3), abs_error_kJ=round(abs(err), 3),
            sign_ok=(bool(math.copysign(1, A_kJ) == math.copysign(1, M_kJ)) if both else None),
            takeuchi_inoue_kJ=None,  # 2005 table not available in readable form
        ))

    n = len(rows)
    errs = [r["error_kJ"] for r in rows]
    signed = [r for r in rows if r["sign_ok"] is not None]
    summary = dict(
        temperature_K=T_EVAL,
        count=n,
        mean_error_kJ=round(sum(errs) / n, 2) if n else None,
        mean_abs_error_kJ=round(sum(abs(e) for e in errs) / n, 2) if n else None,
        rms_error_kJ=round(math.sqrt(sum(e * e for e in errs) / n), 2) if n else None,
        right_sign_fraction=round(sum(1 for r in signed if r["sign_ok"]) / len(signed), 3)
        if signed else None,
        right_sign_count=sum(1 for r in signed if r["sign_ok"]),
        sign_compared_count=len(signed),
        takeuchi_inoue_check="not available (paper's table not readable)",
    )
    worst = sorted(rows, key=lambda r: -r["abs_error_kJ"])[:10]

    print("\nAssessed liquid pairs compared: %d (T = %.0f K)" % (n, T_EVAL))
    for k in ("mean_error_kJ", "mean_abs_error_kJ", "rms_error_kJ", "right_sign_fraction"):
        print("  %-20s %s" % (k, summary[k]))
    print("  worst ten (|Miedema - assessed|, kJ/mol of atoms):")
    for r in worst:
        print("    %-8s %-14s assessed %8.2f  miedema %8.2f  error %8.2f" % (
            r["pair"], r["source"], r["assessed_kJ"], r["miedema_kJ"], r["error_kJ"]))

    with open(OUT_JSON, "w", encoding="utf-8") as fh:
        json.dump(dict(summary=summary, worst_ten=[r["pair"] for r in worst], pairs=rows),
                  fh, indent=1)
    print("\nwrote %s" % OUT_JSON)


if __name__ == "__main__":
    main()
