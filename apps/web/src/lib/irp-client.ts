import 'server-only';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import {
  IrpAuthResponseSchema,
  type IrpGenerateRequest,
  IrpResponseSchema,
  type IrpSuccessResponse,
} from '@/server/schemas/irp';

const SANDBOX_BASE = 'https://einv-apisandbox.nic.in';
const PROD_BASE = 'https://einvoice1.gst.gov.in';

function base(): string {
  return env.NIC_IRP_SANDBOX ? SANDBOX_BASE : PROD_BASE;
}

export interface IrpResult {
  ok: true;
  irn: string;
  ackNo: string;
  ackDate: string;
  signedQrCode: string;
}

export interface IrpError {
  ok: false;
  code: string;
  message: string;
}

export type IrpCallResult = IrpResult | IrpError;

async function authenticate(): Promise<string> {
  const {
    NIC_IRP_USER_ID: userId,
    NIC_IRP_PASSWORD: password,
    NIC_IRP_GSTIN: gstin,
    NIC_IRP_APP_KEY: appKey,
  } = env;

  if (!userId || !password || !gstin || !appKey) {
    throw new Error('NIC IRP credentials not configured (NIC_IRP_USER_ID/PASSWORD/GSTIN/APP_KEY)');
  }

  const res = await fetch(`${base()}/eivital/v1.04/Auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', client_id: gstin },
    body: JSON.stringify({
      UserName: userId,
      Password: password,
      AppKey: appKey,
      ForceRefreshAccessToken: true,
    }),
  });

  const raw = await res.json();
  const parsed = IrpAuthResponseSchema.safeParse(raw);

  if (!parsed.success || parsed.data.Status !== 1) {
    throw new Error(`IRP auth failed: ${JSON.stringify(raw)}`);
  }

  return parsed.data.Data.AuthToken;
}

/**
 * Submit a B2B tax invoice to NIC IRP and obtain an IRN + signed QR code.
 * Returns `ok: false` for NIC-side errors — caller decides whether to retry.
 * Throws only on network failure or misconfigured credentials.
 */
export async function generateIrn(payload: IrpGenerateRequest): Promise<IrpCallResult> {
  // ---------------------------------------------------------------------------
  // Mock mode: fires when ANY NIC credential is absent.
  // Returns a deterministic fake IRN derived from seller GSTIN + doc number + date.
  // Set all four NIC_IRP_* env vars to switch to the real IRP.
  // ---------------------------------------------------------------------------
  if (!env.NIC_IRP_GSTIN || !env.NIC_IRP_USER_ID || !env.NIC_IRP_PASSWORD || !env.NIC_IRP_APP_KEY) {
    const { createHash } = await import('node:crypto');
    const sellerGstin = payload.SellerDtls.Gstin || 'MOCK_GSTIN';
    const irnSource = `${sellerGstin}/${payload.DocDtls.No}/${payload.DocDtls.Dt}`;
    const irn = createHash('sha256').update(irnSource).digest('hex').toUpperCase().slice(0, 64);
    const ackNo = `MOCK${Date.now().toString().slice(-10)}`;
    const ackDate = new Date().toISOString().slice(0, 10);
    logger.info(
      '[MOCK IRP] Returning deterministic fake IRN — set all NIC_IRP_* vars to use real IRP',
      {
        docNo: payload.DocDtls.No,
        irn,
      },
    );
    return {
      ok: true,
      irn,
      ackNo,
      ackDate,
      signedQrCode: `MOCK_QR_${payload.DocDtls.No}_${irn.slice(0, 20)}`,
    };
  }

  const gstin = env.NIC_IRP_GSTIN;

  let authToken: string;
  try {
    authToken = await authenticate();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error('IRP auth failed', { error: message });
    return { ok: false, code: 'AUTH_FAILED', message };
  }

  const res = await fetch(`${base()}/eicore/v1.03/Invoice`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      client_id: gstin,
      user_name: env.NIC_IRP_USER_ID ?? '',
      AuthToken: authToken,
    },
    body: JSON.stringify(payload),
  });

  const raw = await res.json();
  const parsed = IrpResponseSchema.safeParse(raw);

  if (!parsed.success) {
    logger.error('IRP response failed Zod validation', { issues: parsed.error.issues, raw });
    return {
      ok: false,
      code: 'SCHEMA_MISMATCH',
      message: `IRP response shape unexpected: ${parsed.error.issues[0]?.message}`,
    };
  }

  if (parsed.data.Status === 0) {
    const first = parsed.data.ErrorDetails[0];
    return {
      ok: false,
      code: first?.ErrorCode ?? 'IRP_ERROR',
      message: first?.ErrorMessage ?? 'Unknown IRP error',
    };
  }

  const data = (parsed.data as IrpSuccessResponse).Data;
  return {
    ok: true,
    irn: data.Irn,
    ackNo: data.AckNo,
    ackDate: data.AckDt,
    signedQrCode: data.SignedQRCode,
  };
}

/** Health ping — returns true if IRP is reachable within 5 s. */
export async function pingIrp(): Promise<boolean> {
  try {
    const res = await fetch(`${base()}/eivital/v1.04/ping`, {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
