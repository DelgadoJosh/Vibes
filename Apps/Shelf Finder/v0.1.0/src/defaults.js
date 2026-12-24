// The starting configuration. Everything here is data a person can edit; see CONTRACT.md.
export const DEFAULT_RULES = {
  windowMs: 4000,        // reads newer than this count towards a shelf's score
  minReads: 2,           // a shelf needs this many reads in the window to be considered
  minRssi: -80,          // weaker reads are ignored (reads with rssi null always count)
  switchMarginDb: 3,     // a new shelf must beat the current one by this much...
  switchAfterMs: 2000,   // ...for this long before the item moves
  missingAfterMs: 8000,  // unseen this long, while its shelf is still being scanned = missing
}

export function defaultConfig() {
  return {
    version: 1,
    shelves: [
      { id: 's1', name: 'Top shelf', order: 1 },
      { id: 's2', name: 'Middle shelf', order: 2 },
      { id: 's3', name: 'Bottom shelf', order: 3 },
    ],
    readers: [{ id: 'sim', driver: 'simulator', options: { tech: 'hf', material: 'wood', intervalMs: 500, seed: 1 } }],
    antennas: [
      { id: 'sim:1', readerId: 'sim', port: 1, shelfId: 's1', offsetDb: 0 },
      { id: 'sim:2', readerId: 'sim', port: 2, shelfId: 's2', offsetDb: 0 },
      { id: 'sim:3', readerId: 'sim', port: 3, shelfId: 's3', offsetDb: 0 },
    ],
    rules: { ...DEFAULT_RULES },
  }
}
