import { z } from 'zod';
import { type Result, err, ok } from '../types/common';
import { type VehicleType, computeValidityDays } from './validity';

/**
 * E-way bill payload (NIC EWB API).
 * Schema per https://docs.ewaybillgst.gov.in (Tax Payer / Generate EWB).
 */

export const EwbPayloadSchema = z.object({
  supplyType: z.enum(['I', 'O']),
  subSupplyType: z.string().min(1).max(2),
  docType: z.enum(['INV', 'BIL', 'BOE', 'CHL', 'CNT', 'OTH']),
  docNo: z.string().min(1).max(16),
  docDate: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/),
  fromGstin: z.string().length(15),
  fromTrdName: z.string().min(1).max(100),
  fromAddr1: z.string().min(1).max(120),
  fromPlace: z.string().min(1).max(50),
  fromPincode: z.number().int().min(100000).max(999999),
  fromStateCode: z.string().length(2),
  toGstin: z.string().length(15),
  toTrdName: z.string().min(1).max(100),
  toAddr1: z.string().min(1).max(120),
  toPlace: z.string().min(1).max(50),
  toPincode: z.number().int().min(100000).max(999999),
  toStateCode: z.string().length(2),
  totalValue: z.number().nonnegative(),
  cgstValue: z.number().nonnegative().optional(),
  sgstValue: z.number().nonnegative().optional(),
  igstValue: z.number().nonnegative().optional(),
  cessValue: z.number().nonnegative().optional(),
  totInvValue: z.number().nonnegative(),
  transMode: z.enum(['1', '2', '3', '4']),
  transDistance: z.number().int().min(0).max(4000),
  transporterId: z.string().length(15).optional(),
  transporterName: z.string().max(100).optional(),
  vehicleNo: z.string().max(20).optional(),
  vehicleType: z.enum(['R', 'O']),
  validityDays: z.number().int().nonnegative(),
});

export type EwbPayload = z.infer<typeof EwbPayloadSchema>;

export type BuildEwbInput = Omit<EwbPayload, 'validityDays' | 'vehicleType'> & {
  vehicle: VehicleType;
};

export function buildEwayPayload(input: BuildEwbInput): Result<EwbPayload, string> {
  const validityDays = computeValidityDays(input.transDistance, input.vehicle);
  const { vehicle, ...rest } = input;
  const candidate = {
    ...rest,
    vehicleType: (vehicle === 'ODC' ? 'O' : 'R') as 'R' | 'O',
    validityDays,
  };
  const parsed = EwbPayloadSchema.safeParse(candidate);
  if (!parsed.success) return err(`ewb payload invalid: ${parsed.error.message}`);
  return ok(parsed.data);
}
