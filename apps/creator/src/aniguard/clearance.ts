import { posedClothing, type Clearance } from '@character-studio/cloth-engine';
export { posedClothing };

// Run after the mixer and re-read the corrected render surface. A passing
// skeleton trajectory alone says nothing about contacts on a dressed rig.
export function checkClearance(samples: Clearance[], expected: string[]) {
  const failures: string[] = [];
  for (const slot of expected) {
    if (!samples.some((s) => s.slot === slot)) failures.push(slot + ' missing');
  }
  for (const row of samples) {
    if (!row.samples || row.singular || !Number.isFinite(row.residualMm))
      failures.push(row.slot + ' invalid surface sample');
    else if (row.penetrations || row.residualMm > 1)
      failures.push(row.slot + ' penetration ' + row.residualMm.toFixed(2) + ' mm');
  }
  return failures;
}
