import { computeChecksum } from './checksum';

/**
 * Generate a mock GSTIN for tests. NEVER use in production — these are
 * structurally valid (correct checksum) but not registered with GSTN.
 */
export function generateMockGstin(
  stateCode = '36',
  pan = 'AAACC1234A',
  entity = '1',
  defaultCh = 'Z',
): string {
  if (stateCode.length !== 2) throw new RangeError('stateCode must be 2 chars');
  if (pan.length !== 10) throw new RangeError('pan must be 10 chars');
  if (entity.length !== 1) throw new RangeError('entity must be 1 char');
  if (defaultCh.length !== 1) throw new RangeError('defaultCh must be 1 char');
  const first14 = `${stateCode}${pan}${entity}${defaultCh}`.toUpperCase();
  const checksum = computeChecksum(first14);
  return `${first14}${checksum}`;
}
