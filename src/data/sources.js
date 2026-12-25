// Source registry: key -> { title, url, access }. Mirrors REFERENCES.md.
// access: 'read' (page content used), 'search' (excerpt used), 'pointer' (landing page only).
export const SOURCES = {
  'S-NIST-CUSN': { title: 'NIST: Cu-Sn calculated phase diagram (invariants)', url: 'https://www.metallurgy.nist.gov/phase/solder/cusn.html', access: 'read' },
  'S-NIST-CUPBSN': { title: 'NIST: Cu-Pb-Sn phase diagrams', url: 'https://www.metallurgy.nist.gov/phase/solder/cupbsn.html', access: 'search' },
  'S-PRINCETON-MAE324': { title: 'Princeton MAE 324: eutectic systems (lecture notes)', url: 'https://www.princeton.edu/~maelabs/mae324/09/09mae_25.htm', access: 'search' },
  'S-PRINCETON-MATER37': { title: 'Princeton: materials table, Sn-Pb solubilities', url: 'https://www.princeton.edu/~maelabs/hpt/materials/mater_37.htm', access: 'search' },
  'S-BYU-CHE378': { title: 'BYU ChE 378 lecture notes (Fall 2023)', url: 'https://www.et.byu.edu/~mjm82/che378/Fall2023/LectureNotes/Lecture_19_notes.pdf', access: 'search' },
  'S-CAM-ALSI': { title: 'Cambridge Phase Transformations: Al-Si casting alloys', url: 'https://www.phase-trans.msm.cam.ac.uk/abstracts/M7-8.html', access: 'search' },
  'S-DOITPOMS-CUZN': { title: 'DoITPOMS (Cambridge): Cu-Zn phase diagram', url: 'https://doitpoms.ac.uk/miclib/phase_diagrams.php?id=12', access: 'search' },
  'S-DOITPOMS-CUALLOYS': { title: 'DoITPOMS (Cambridge): copper alloys', url: 'https://www.doitpoms.ac.uk/tlplib/microstructural_exam/cualloys.php', access: 'search' },
  'S-GETTY-BRONZE': { title: 'Getty Conservation Institute: bronze guidelines atlas', url: 'https://www.getty.edu/publications/bronze-guidelines/visual-atlas/132/', access: 'search' },
  'S-FRACTORY': { title: 'Fractory: Iron-carbon phase diagram explained', url: 'https://fractory.com/iron-carbon-phase-diagram/', access: 'search' },
  'S-SAE-J403': { title: 'SAE J403: chemical compositions of SAE carbon steels', url: 'https://saemobilus.sae.org/content/J403_201406', access: 'search' },
  'S-ASTM-A240': { title: 'ASTM A240: stainless steel plate, sheet, strip', url: 'https://www.astm.org/', access: 'pointer' },
  'S-ASTM-A29': { title: 'ASTM A29: carbon and alloy steel bars', url: 'https://www.astm.org/', access: 'pointer' },
  'S-CDA': { title: 'Copper Development Association: copper alloy designations', url: 'https://www.copper.org/', access: 'pointer' },
  'S-ASM-VOL3': { title: 'ASM International: Alloy Phase Diagrams (Vol. 3) and Phase Diagram Database', url: 'https://www.asminternational.org/', access: 'pointer' },
  'S-CALLISTER': { title: 'Callister & Rethwisch, Materials Science and Engineering (textbook)', url: null, access: 'pointer' },
  'S-CRC': { title: 'CRC Handbook of Chemistry and Physics (textbook)', url: null, access: 'pointer' },
};
