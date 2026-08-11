import { type Result, err, ok } from '../types/common';

/**
 * Parse the SignedQRCode field returned by NIC IRP — it is a JWT (compact
 * serialization). We decode the payload (base64url) without verifying the
 * signature here; signature verification belongs to the IRP integration layer
 * with the NIC public certificate.
 */

export interface SignedQrPayload {
  SellerGstin: string;
  BuyerGstin: string;
  DocNo: string;
  DocDt: string;
  TotInvVal: number;
  ItemCnt: number;
  MainHsnCode: string;
  IRN?: string;
  [k: string]: unknown;
}

export interface ParsedSignedQr {
  header: Record<string, unknown>;
  payload: SignedQrPayload;
  signature: string;
}

/** Decode a base64url string. Browser-safe with Node fallback. */
function base64UrlDecode(s: string): string {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  if (typeof globalThis.atob === 'function') {
    return globalThis.atob(b64);
  }
  return Buffer.from(b64, 'base64').toString('binary');
}

/** Parse the JWT. Does NOT verify signature. */
export function parseSignedQr(jwt: string): Result<ParsedSignedQr, string> {
  if (typeof jwt !== 'string' || !jwt) return err('signedQr is empty');
  const parts = jwt.split('.');
  if (parts.length !== 3) return err(`signedQr has ${parts.length} parts; expected 3 (JWT)`);
  try {
    const headerJson = base64UrlDecode(parts[0] ?? '');
    const payloadJson = base64UrlDecode(parts[1] ?? '');
    const header = JSON.parse(headerJson) as Record<string, unknown>;
    const payload = JSON.parse(payloadJson) as SignedQrPayload;
    return ok({ header, payload, signature: parts[2] ?? '' });
  } catch (e) {
    return err(`failed to decode signedQr: ${(e as Error).message}`);
  }
}
