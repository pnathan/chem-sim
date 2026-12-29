"""Miedema semi-empirical estimate of regular-solution interaction parameters.

Purpose: give an L0 (J per mole of atoms) for element pairs that no open thermodynamic
database assesses, so that any of the elements below can be mixed in the lab. Every
number produced here is an ESTIMATE and must be labelled as such in the UI.

Public API
    interaction(a, b, phase='LIQUID') -> L0 in J/mol of atoms, for the regular
        solution G_ex = x_A x_B L0 (so that H_mix(x=0.5) = L0 / 4).
    dH_chem(a, b, x=0.5, liquid=True) -> chemical (Miedema) enthalpy of mixing in kJ/mol of atoms.
    elastic_L0(a, b) -> size-mismatch contribution to L0 in kJ/mol (solids only; capped in interaction()).

Element symbols are upper case (FE, CU, ...). Phase 'LIQUID' selects the liquid rules;
any other phase name is treated as a solid solution.

Model (de Boer, Boom, Mattens, Miedema, Niessen, "Cohesion in Metals", 1988;
Miedema, Philips Tech. Rev. 1973/1976; Takeuchi & Inoue, Mater. Trans. 46 (2005) 2817)

    dH_chem(x) = f_AB * V_AB * c_A^s * c_B^s * 2P * [ -(dphi)^2 + (Q/P) * (dn)^2 - R/P ] / (1/n_A + 1/n_B)

    V_AB      = x_A V_A + x_B V_B,            V = V_m^(2/3)      [cm^2]
    c_A^s     = x_A V_A / V_AB  (surface fraction),  c_B^s = 1 - c_A^s
    phi       = electronegativity-like work function  [V]
    n         = n_ws^(1/3)                            [d.u.^(1/3)]
    dphi, dn  = differences of phi and n between A and B
    P         = 14.2 (TM-TM), 12.35 (TM with non-TM), 10.7 (non-TM pair)  [units such that 2P
                 gives kJ/mol with V in cm^2, phi in V, n in d.u.^(1/3); checked, see below]
    Q/P       = 9.4
    R/P       = f * r_A * r_B only for a transition metal (TM) paired with a non-TM; 0 otherwise.
    f         = 0.73 for liquids, 1.0 for solids (applied to R/P only)
    f_AB      = 1 (liquid and solid solutions)
    r (hybridisation numbers, as given by the lead; NOT verified against a source):
        non-TM: AL 1.9, ZN 1.4, MG 0.4, SN 2.1, PB 2.1, BI 2.3, SB 2.3, SI 2.1, C 2.1
        TM:     CU 0.3, AG 0.15, all other TM 1.0
    Ideal-solution sum check: the equiatomic values of this formula reproduce the unit
    checks of the lead (Fe-Ni -1.6, Fe-Al -11.1, Ni-Al -22.4, Fe-Cu +13.0, Ti-Ni -34.4,
    Fe-Pb +28.9, Fe-Ag +28.1 kJ/mol); see miedema_check.py for the comparison with assessed
    liquids. Cu-Zn comes out at -3.8 kJ/mol with the R/P term (the lead's expectation was +1);
    without the R/P term it would be +1.5.

    L0 = 4 * dH_chem(x=0.5)                                  (liquid and solid)

Structural (graphite -> metallic, ~100 kJ/mol for C; ~34 kJ/mol for Si) promotion is NOT
added here: the SGTE unary G of LIQUID/FCC/BCC/HCP already contains it, so adding it again
would double count.

Solid solutions: elastic size mismatch (Friedel / Eshelby form, dilute limit), per mole of
solute, for solute B in matrix A:

    E(B in A) = 2 K_A G_A (V_B - V_A)^2 / (3 K_A V_A + 4 G_A V_B)

where V = V_m [cm^3/mol], K and G in GPa (so the result is kJ/mol). The two dilute limits are
averaged. For a regular solution the mean of the two dilute partial enthalpies equals the
interaction parameter Omega, so L0_el = mean(E(B in A), E(A in B)) (not multiplied by 4).
The elastic part is capped at +120 kJ/mol, as requested. Elastic terms are not added for
the liquid.

Molar volumes: V_m = (V^(2/3))^(3/2). Carbon has no metallic modulus here (interstitial),
so its elastic term is set to zero and stated as such.

Sources and status of each constant
- Table of phi*, n_ws^(1/3) and V^(2/3): compared with the Wikipedia "Miedema's model" parameter
  table (which cites de Boer et al. 1988) and checked for self-consistency against V_m
  (V^(2/3) = V_m^(2/3); e.g. Fe 7.09 cm^3/mol -> 3.69, Ni 6.59 -> 3.52, Cu 7.11 -> 3.70,
  Al 10.0 -> 4.64, Zn 9.16 -> 4.38, Mg 14.0 -> 5.81). Agreement: all rows except the ones flagged.
  Flags:
    TI: 4.82 kept (the Wikipedia row gives 4.12, which is V's value; Ti V_m 10.64 -> 4.84 supports 4.82).
    PB: 4.10 / 1.15 / 6.94 kept (Pb V_m 18.26 -> 6.94 supports it). Wikipedia gives 4.15 / 1.16 / 7.2.
        The Fe-Pb check value is insensitive to this (+28.9 vs +28.7 kJ/mol).
    BI: 4.15 / 1.16 / 7.20 kept as the lead gave, but these are the same numbers Wikipedia gives
        for Pb. Bi V_m 21.3 would give ~7.7. NOT VERIFIED; the solder file gives a check.
    W:  4.80 / 1.81 / 4.50 kept (W V_m 9.47 -> 4.48 supports 4.50). Wikipedia gives 5.2 / 1.85 / 4.28.
    C:  6.20 / 1.90 / 1.80 kept as the lead gave. Wikipedia gives 6.24 / 1.77 / 2.2. NOT VERIFIED.
        Carbon is an interstitial non-metal here; use of the metallic parameters is a stretch.
    SI: 4.70 / 1.50 / 4.20 agrees with Wikipedia. (Si V_m 12.06 would give 5.26; kept, minor.)
- P = 14.2, 12.35, 10.7 and Q/P = 9.4: as the lead gave; consistent with the unit checks above.
  NOT independently verified (the Takeuchi-Inoue 2005 paper was not reachable: the J-STAGE landing
  page has no table).
- R/P hybridisation numbers and the f = 0.73 liquid factor: as the lead gave. NOT VERIFIED.
- Takeuchi-Inoue (2005) equiatomic liquid mixing enthalpies: NOT AVAILABLE in readable form,
  so they are not in the check column.
- Bulk K and shear G (room temperature, GPa): Wikipedia "Elastic properties of the elements (data
  page)", WebElements column. Zr K, Si G and Mo G (Mo 120 there, 126 recalled) are either n/a or
  differ; Zr K = 94 and Si G = 66 are recalled values, NOT VERIFIED.
  Some other sources (Wikipedia "Shear modulus") list Fe G = 52.5 and Cu G = 44.7; not used.
"""

import math

# ---------------------------------------------------------------------------------------
# Element table: phi (V), n_ws^(1/3) (d.u.^(1/3)), V^(2/3) (cm^2), K and G (GPa).
# Non-metals/semiconductors and interstitials are marked by K or G = None where needed.
# ---------------------------------------------------------------------------------------
ELEMENTS = {
    #        phi     n13     v23    K     G     TM
    "FE": dict(phi=4.93, n13=1.77, v23=3.69, K=170, G=82, tm=True),
    "C":  dict(phi=6.20, n13=1.90, v23=1.80, K=None, G=None, tm=False),  # interstitial, see notes
    "MN": dict(phi=4.45, n13=1.61, v23=3.78, K=120, G=81, tm=True),
    "CR": dict(phi=4.65, n13=1.73, v23=3.74, K=160, G=115, tm=True),
    "NI": dict(phi=5.20, n13=1.75, v23=3.52, K=180, G=76, tm=True),
    "SI": dict(phi=4.70, n13=1.50, v23=4.20, K=98, G=66, tm=False),
    "MO": dict(phi=4.65, n13=1.77, v23=4.45, K=230, G=120, tm=True),
    "V":  dict(phi=4.25, n13=1.64, v23=4.12, K=160, G=47, tm=True),
    "W":  dict(phi=4.80, n13=1.81, v23=4.50, K=310, G=161, tm=True),
    "CU": dict(phi=4.45, n13=1.47, v23=3.70, K=140, G=48, tm=True),
    "AL": dict(phi=4.20, n13=1.39, v23=4.64, K=76, G=26, tm=False),
    "ZN": dict(phi=4.10, n13=1.32, v23=4.38, K=70, G=43, tm=False),
    "SN": dict(phi=4.15, n13=1.24, v23=6.43, K=58, G=18, tm=False),
    "PB": dict(phi=4.10, n13=1.15, v23=6.94, K=46, G=5.6, tm=False),
    "AG": dict(phi=4.35, n13=1.36, v23=4.72, K=100, G=30, tm=True),
    "BI": dict(phi=4.15, n13=1.16, v23=7.20, K=31, G=12, tm=False),
    "SB": dict(phi=4.40, n13=1.26, v23=6.60, K=42, G=20, tm=False),
    "TI": dict(phi=3.80, n13=1.52, v23=4.82, K=110, G=44, tm=True),
    "CO": dict(phi=5.10, n13=1.75, v23=3.55, K=180, G=75, tm=True),
    "MG": dict(phi=3.45, n13=1.17, v23=5.81, K=45, G=17, tm=False),
    "ZR": dict(phi=3.45, n13=1.41, v23=5.81, K=94, G=33, tm=True),   # K recalled, not verified
    "NB": dict(phi=4.05, n13=1.64, v23=4.89, K=170, G=38, tm=True),
}

ELEMENT_ORDER = ["FE", "C", "MN", "CR", "NI", "SI", "MO", "V", "W", "CU", "AL", "ZN",
                 "SN", "PB", "AG", "BI", "SB", "TI", "CO", "MG", "ZR", "NB"]

# Hybridisation numbers r (lead's values, not verified)
R_NONTM = {"AL": 1.9, "ZN": 1.4, "MG": 0.4, "SN": 2.1, "PB": 2.1, "BI": 2.3, "SB": 2.3,
           "SI": 2.1, "C": 2.1}
R_TM = {"CU": 0.3, "AG": 0.15}   # all other TM: 1.0

Q_OVER_P = 9.4
F_LIQUID = 0.73
F_SOLID = 1.0
ELASTIC_CAP_KJ = 120.0


def _el(sym):
    try:
        return ELEMENTS[sym.upper()]
    except KeyError:
        raise ValueError("element not in Miedema table: %r" % sym)


def P_value(a, b):
    """P for the pair: 14.2 TM-TM, 12.35 TM with non-TM, 10.7 non-TM pair."""
    ta, tb = _el(a)["tm"], _el(b)["tm"]
    if ta and tb:
        return 14.2
    if ta or tb:
        return 12.35
    return 10.7


def r_hyb(sym):
    s = sym.upper()
    if _el(s)["tm"]:
        return R_TM.get(s, 1.0)
    return R_NONTM[s]


def R_over_P(a, b, liquid):
    """R/P is nonzero only for a TM paired with a non-TM."""
    ta, tb = _el(a)["tm"], _el(b)["tm"]
    if ta == tb:
        return 0.0
    f = F_LIQUID if liquid else F_SOLID
    return f * r_hyb(a) * r_hyb(b)


def dH_chem(a, b, x=0.5, liquid=True):
    """Miedema chemical enthalpy of mixing, kJ/mol of atoms, at mole fraction x = x_A."""
    A, B = _el(a), _el(b)
    xA, xB = x, 1.0 - x
    VA, VB = A["v23"], B["v23"]
    V_AB = xA * VA + xB * VB
    cA = xA * VA / V_AB
    cB = 1.0 - cA
    P = P_value(a, b)
    dphi = A["phi"] - B["phi"]
    dn = A["n13"] - B["n13"]
    bracket = -dphi * dphi + Q_OVER_P * dn * dn - R_over_P(a, b, liquid)
    denom = 1.0 / A["n13"] + 1.0 / B["n13"]
    # f_AB = 1 for liquid and solid solutions
    return V_AB * cA * cB * 2.0 * P * bracket / denom


def _dilute_E(matrix, solute):
    """Friedel/Eshelby size-mismatch energy of one solute atom in a matrix, kJ/mol."""
    M, S = _el(matrix), _el(solute)
    if M["K"] is None or S["K"] is None or M["G"] is None or S["G"] is None:
        return 0.0
    VM = M["v23"] ** 1.5   # molar volume, cm^3/mol
    VS = S["v23"] ** 1.5
    KA, GA = M["K"], M["G"]   # GPa; result is GPa*cm^3/mol = kJ/mol
    return 2.0 * KA * GA * (VS - VM) ** 2 / (3.0 * KA * VM + 4.0 * GA * VS)


def elastic_L0(a, b):
    """Size-mismatch contribution to L0 (kJ/mol), mean of the two dilute limits, uncapped."""
    return 0.5 * (_dilute_E(a, b) + _dilute_E(b, a))


def interaction(a, b, phase="LIQUID"):
    """L0 in J/mol of atoms for the regular solution G_ex = x_A x_B L0.

    L0 = 4 * dH_chem(0.5)  (+ capped elastic term for solid phases).
    """
    liquid = str(phase).upper() == "LIQUID"
    L0 = 4.0 * dH_chem(a, b, 0.5, liquid=liquid)
    if not liquid:
        L0 += min(elastic_L0(a, b), ELASTIC_CAP_KJ)
    return 1000.0 * L0


def elastic(a, b):
    """Solid-only size-mismatch term in J/mol: the capped elastic part that interaction(a, b, 'FCC_A1') adds."""
    return 1000.0 * min(elastic_L0(a, b), ELASTIC_CAP_KJ)


def all_pairs():
    els = ELEMENT_ORDER
    for i in range(len(els)):
        for j in range(i + 1, len(els)):
            yield els[i], els[j]


if __name__ == "__main__":
    print("%-8s %10s %10s %10s" % ("pair", "dH_liq", "L0_liq", "L0_sol"))
    for a, b in all_pairs():
        dh = dH_chem(a, b, 0.5, liquid=True)
        print("%-8s %10.2f %10.0f %10.0f" % (
            a + "-" + b, dh, interaction(a, b, "LIQUID"), interaction(a, b, "FCC_A1")))
