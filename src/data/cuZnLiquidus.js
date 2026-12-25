// Cu-Zn liquidus and solidus, copper-rich side (0-37 wt% Zn), DIGITISED from the DoITPOMS (University of Cambridge)
// Cu-Zn phase diagram image, https://www.doitpoms.ac.uk/miclib/phase_diagrams/imagesPD/CuZn2.png
// (page: https://www.doitpoms.ac.uk/miclib/phase_diagrams.php?id=12), 2026-12-25.
// Method: axes calibrated from the image's tick marks (5 px per wt% Zn; 38.9 px per 100 C, 1200 C at the top frame),
// then the curve pixels read per column. Pixel accuracy about +/-3 C and +/-0.2 wt%. The accuracy of the
// source diagram itself is not stated. Above 32.5 wt% Zn the solidus is the peritectic horizontal (899 C);
// the beta region above 37 wt% Zn is NOT included.
export const CUZN = {
  source: 'DoITPOMS Cu-Zn diagram (digitised)',
  status: 'digitised (+/-3 C pixel accuracy)',
  xMax: 37,
  // wt% Zn, liquidus C, solidus C
  table: [
    [0, 1084.6, 1084.6],
    [5, 1064, 1056],
    [10, 1043, 1030],
    [15, 1023, 1005],
    [20, 999, 976],
    [25, 974, 945],
    [28, 958, 927],
    [30, 945, 915],
    [32, 935, 902],
    [33, 930, 899],
    [34, 922, 899],
    [35, 917, 899],
    [36, 912, 899],
    [37, 903, 899],
  ],
};
