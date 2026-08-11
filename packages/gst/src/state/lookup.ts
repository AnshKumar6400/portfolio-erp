import { type Result, err, ok } from '../types/common';
import { STATE_BY_CODE, STATE_BY_NAME, STATE_CODES, type StateInfo } from './codes';

/** Look up state info from a 2-digit code. Returns Result. */
export function getStateByCode(code: string): Result<StateInfo, string> {
  const normalized = code.trim().padStart(2, '0');
  const info = STATE_BY_CODE.get(normalized);
  if (!info) return err(`unknown state code: ${code}`);
  return ok(info);
}

/** Look up state info from name (case-insensitive). Returns Result. */
export function getStateByName(name: string): Result<StateInfo, string> {
  const normalized = name.toLowerCase().trim();
  const info = STATE_BY_NAME.get(normalized);
  if (!info) return err(`unknown state name: ${name}`);
  return ok(info);
}

/** Convert state code to full name. Returns null if unknown. */
export function stateCodeToName(code: string): string | null {
  const r = getStateByCode(code);
  return r.ok ? r.value.name : null;
}

/** Convert state name to 2-digit code. Returns null if unknown. */
export function nameToStateCode(name: string): string | null {
  const r = getStateByName(name);
  return r.ok ? r.value.code : null;
}

/** Is this state code a Union Territory? */
export function isUnionTerritory(code: string): boolean {
  const r = getStateByCode(code);
  return r.ok && r.value.isUnionTerritory;
}

/** Is this code a valid Indian state/UT code (01-38, plus 96/97 specials)? */
export function isValidStateCode(code: string): boolean {
  return STATE_BY_CODE.has(code.trim().padStart(2, '0'));
}

/** All states (excluding 96/97 specials). */
export function listStates(): readonly StateInfo[] {
  return STATE_CODES.filter((s) => s.code !== '96' && s.code !== '97');
}
