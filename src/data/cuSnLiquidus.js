// Cu-Sn liquidus and solidus, copper-rich side (0-14.3 wt% Sn), DIGITISED from the NIST calculated Cu-Sn diagram,
// https://www.metallurgy.nist.gov/phase/solder/cusn-w.jpg (page https://www.metallurgy.nist.gov/phase/solder/cusn.html),
// 2026-12-25. The diagram is CALCULATED (Shim et al. 1996 assessment), not measured, and shows mass % Cu on the axis;
// here converted to wt% Sn = 100 - mass % Cu. Axes calibrated from the image tick marks (7.185 px per mass % Cu,
// 0.599 px per C). Pixel accuracy about +/-3 C. The last row's solidus (796 C) is the NIST invariant value; the raw pixel read there was
// 786-797 C. The table ends at the (Cu) solubility limit at the peritectic
// (14.3 wt% Sn, 796 C in the NIST invariant table); beyond it (beta, gamma, intermetallics) is NOT modelled.
export const CUSN = {
  source: 'NIST calculated Cu-Sn diagram (digitised)',
  status: 'digitised from a CALCULATED diagram (+/-3 C pixel accuracy)',
  xMax: 14.3,
  // wt% Sn, liquidus C, solidus C
  table: [
    [0, 1084.6, 1084.6],
    [1, 1079, 1021],
    [2, 1073, 983],
    [3, 1064, 954],
    [4, 1056, 932],
    [5, 1048, 912],
    [6, 1039, 896],
    [7, 1031, 881],
    [8, 1021, 867],
    [9, 1009, 852],
    [10, 999, 841],
    [11, 987, 829],
    [12, 976, 819],
    [13, 964, 810],
    [14, 951, 799],
    [14.3, 947, 796],
  ],
};
