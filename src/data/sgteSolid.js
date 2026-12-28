// Solid-phase enthalpy tables H(T) - H(298.15 K) in kJ/mol up to the melting point for Sn, Ag, Bi, Sb, derived from the SGTE pure-element data (Dinsdale 1991) contained in the NIST solder database
// (http://www.metallurgy.nist.gov/phase/solder/solder.tdb, Kattner) with pycalphad 0.13 (scripts/calphad/pure_sgte.py, 2026-12-28). Same structure as janafSolid.js. METHOD CHECK: the same procedure reproduces JANAF for Cu and Pb
// (heat of fusion 13.27 vs 13.14 kJ/mol for Cu and 4.775 vs 4.774 for Pb; Cp(298) 24.45 vs 24.44 and 26.84 vs 26.84 J/mol/K). Generated, not edited by hand.
export const SGTE_SOLID = {
  Sn: { Tm_janaf: 505.07, cpS298: 26.94, cpL: 29.54, dHfus_kJmol: 7.03, H: [[298.15,0],[300,0.0499],[400,2.8392],[500,5.8148],[505.054,5.9699]] },
  Ag: { Tm_janaf: 1234.93, cpS298: 25.4, cpL: 33.47, dHfus_kJmol: 11.298, H: [[298.15,0],[300,0.047],[400,2.6065],[500,5.2129],[600,7.875],[700,10.5994],[800,13.3917],[900,16.257],[1000,19.2006],[1100,22.2273],[1200,25.342],[1234.91,26.4511]] },
  Bi: { Tm_janaf: 544.55, cpS298: 25.52, cpL: 30.26, dHfus_kJmol: 11.298, H: [[298.15,0],[300,0.0472],[400,2.6447],[500,5.3977],[544.532,6.7002]] },
  Sb: { Tm_janaf: 903.78, cpS298: 25.23, cpL: 31.38, dHfus_kJmol: 19.875, H: [[298.15,0],[300,0.0467],[400,2.6101],[500,5.2298],[600,7.9083],[700,10.6672],[800,13.5355],[900,16.545],[903.762,16.6614]] },
};
