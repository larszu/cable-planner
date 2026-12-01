// #1348 — Ausstattung des Vorbilds fuer den ATEM-Emulator: ATEM 2 M/E
// Constellation HD, Software 9.6.2 (`_top`, `_mpl`, `_MAC` und 57 Quellen wie
// im Mitschnitt aus den Tests von atem-connection). Benutzt von
// atem-emulator.mjs, atem-grundzustand-vergleich.mjs und
// tests/atemGrundzustand.test.ts.
export const CONSTELLATION_2ME_HD = {
  productName: 'Emulator ATEM 2 M/E Constellation HD',
  mixEffects: 2,
  keyersPerMe: 4,
  downstreamKeyers: 2,
  aux: 12,
  mediaPlayers: 2,
  superSources: 1,
  superSourceBoxes: 4,
  stills: 40,
  clips: 2,
  macros: 100,
  multiviewers: 2,
  colorGenerators: 2,
  sources: [
    { id: 0, longName: 'Black', shortName: 'BLK', internalPortType: 1 },
    ...Array.from({ length: 20 }, (_, i) => ({ id: i + 1, longName: `Input ${i + 1}`, shortName: `${i + 1}`, internalPortType: 0 })),
    { id: 1000, longName: 'Color Bars', shortName: 'BARS', internalPortType: 2 },
    { id: 2001, longName: 'Color 1', shortName: 'COL1', internalPortType: 3 },
    { id: 2002, longName: 'Color 2', shortName: 'COL2', internalPortType: 3 },
    { id: 3010, longName: 'Media Player 1', shortName: 'MP1', internalPortType: 4 },
    { id: 3011, longName: 'Media Player 1 Key', shortName: 'MP1K', internalPortType: 5 },
    { id: 3020, longName: 'Media Player 2', shortName: 'MP2', internalPortType: 4 },
    { id: 3021, longName: 'Media Player 2 Key', shortName: 'MP2K', internalPortType: 5 },
    { id: 6000, longName: 'Super Source', shortName: 'SSRC', internalPortType: 6 },
    { id: 7001, longName: 'Clean Feed 1', shortName: 'CFD1', internalPortType: 128 },
    { id: 7002, longName: 'Clean Feed 2', shortName: 'CFD2', internalPortType: 128 },
    { id: 7003, longName: 'Clean Feed 3', shortName: 'CFD3', internalPortType: 128 },
    { id: 7004, longName: 'Clean Feed 4', shortName: 'CFD4', internalPortType: 128 },
    ...[1, 2, 3, 4, 5, 6].map((i) => ({ id: 8000 + i, longName: `Auxiliary ${i}`, shortName: `AUX${i}`, internalPortType: 129 })),
    ...[7, 8, 9, 10, 11, 12].map((i) => ({ id: 8000 + i, longName: `Auxiliary ${i}`, shortName: `AX${i}`, internalPortType: 129 })),
    { id: 10010, longName: 'ME 1 Program', shortName: 'M1PG', internalPortType: 128 },
    { id: 10011, longName: 'ME 1 Preview', shortName: 'M1PV', internalPortType: 128 },
    { id: 10020, longName: 'ME 2 Program', shortName: 'M2PG', internalPortType: 128 },
    { id: 10021, longName: 'ME 2 Preview', shortName: 'M2PV', internalPortType: 128 },
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ id: 11000 + i, longName: `Camera ${i} Direct`, shortName: `CD${i}`, internalPortType: 128 })),
  ],
}

