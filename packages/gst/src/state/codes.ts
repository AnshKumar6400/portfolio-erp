/**
 * Indian state and Union Territory codes per GSTN.
 *
 * Codes 01-37 are the canonical states/UTs.
 * Code 96 is reserved for "Other Country" (used in special-economic-zone /
 * deemed-export contexts). Code 97 was used historically for "Other Territory".
 *
 * Source: CBIC notification, india_compliance ERPNext app, GSTN portal.
 * Last reviewed: 2026-05-09.
 */

export interface StateInfo {
  /** 2-digit GSTN state code, e.g. "36". */
  code: string;
  /** Canonical state/UT name. */
  name: string;
  /** ISO 3166-2:IN subdivision code where applicable. */
  iso?: string;
  /** Is this a Union Territory (vs a State)? UTGST applies for some intra-UT transactions. */
  isUnionTerritory: boolean;
}

export const STATE_CODES: readonly StateInfo[] = [
  { code: '01', name: 'Jammu and Kashmir', iso: 'IN-JK', isUnionTerritory: true },
  { code: '02', name: 'Himachal Pradesh', iso: 'IN-HP', isUnionTerritory: false },
  { code: '03', name: 'Punjab', iso: 'IN-PB', isUnionTerritory: false },
  { code: '04', name: 'Chandigarh', iso: 'IN-CH', isUnionTerritory: true },
  { code: '05', name: 'Uttarakhand', iso: 'IN-UT', isUnionTerritory: false },
  { code: '06', name: 'Haryana', iso: 'IN-HR', isUnionTerritory: false },
  { code: '07', name: 'Delhi', iso: 'IN-DL', isUnionTerritory: true },
  { code: '08', name: 'Rajasthan', iso: 'IN-RJ', isUnionTerritory: false },
  { code: '09', name: 'Uttar Pradesh', iso: 'IN-UP', isUnionTerritory: false },
  { code: '10', name: 'Bihar', iso: 'IN-BR', isUnionTerritory: false },
  { code: '11', name: 'Sikkim', iso: 'IN-SK', isUnionTerritory: false },
  { code: '12', name: 'Arunachal Pradesh', iso: 'IN-AR', isUnionTerritory: false },
  { code: '13', name: 'Nagaland', iso: 'IN-NL', isUnionTerritory: false },
  { code: '14', name: 'Manipur', iso: 'IN-MN', isUnionTerritory: false },
  { code: '15', name: 'Mizoram', iso: 'IN-MZ', isUnionTerritory: false },
  { code: '16', name: 'Tripura', iso: 'IN-TR', isUnionTerritory: false },
  { code: '17', name: 'Meghalaya', iso: 'IN-ML', isUnionTerritory: false },
  { code: '18', name: 'Assam', iso: 'IN-AS', isUnionTerritory: false },
  { code: '19', name: 'West Bengal', iso: 'IN-WB', isUnionTerritory: false },
  { code: '20', name: 'Jharkhand', iso: 'IN-JH', isUnionTerritory: false },
  { code: '21', name: 'Odisha', iso: 'IN-OD', isUnionTerritory: false },
  { code: '22', name: 'Chhattisgarh', iso: 'IN-CT', isUnionTerritory: false },
  { code: '23', name: 'Madhya Pradesh', iso: 'IN-MP', isUnionTerritory: false },
  { code: '24', name: 'Gujarat', iso: 'IN-GJ', isUnionTerritory: false },
  { code: '25', name: 'Daman and Diu', iso: 'IN-DD', isUnionTerritory: true },
  {
    code: '26',
    name: 'Dadra and Nagar Haveli and Daman and Diu',
    iso: 'IN-DN',
    isUnionTerritory: true,
  },
  { code: '27', name: 'Maharashtra', iso: 'IN-MH', isUnionTerritory: false },
  { code: '28', name: 'Andhra Pradesh (Old)', isUnionTerritory: false },
  { code: '29', name: 'Karnataka', iso: 'IN-KA', isUnionTerritory: false },
  { code: '30', name: 'Goa', iso: 'IN-GA', isUnionTerritory: false },
  { code: '31', name: 'Lakshadweep', iso: 'IN-LD', isUnionTerritory: true },
  { code: '32', name: 'Kerala', iso: 'IN-KL', isUnionTerritory: false },
  { code: '33', name: 'Tamil Nadu', iso: 'IN-TN', isUnionTerritory: false },
  { code: '34', name: 'Puducherry', iso: 'IN-PY', isUnionTerritory: true },
  { code: '35', name: 'Andaman and Nicobar Islands', iso: 'IN-AN', isUnionTerritory: true },
  { code: '36', name: 'Telangana', iso: 'IN-TG', isUnionTerritory: false },
  { code: '37', name: 'Andhra Pradesh', iso: 'IN-AP', isUnionTerritory: false },
  { code: '38', name: 'Ladakh', iso: 'IN-LA', isUnionTerritory: true },
  { code: '96', name: 'Other Country', isUnionTerritory: false },
  { code: '97', name: 'Other Territory', isUnionTerritory: false },
] as const;

/** Map state code -> StateInfo for O(1) lookup. */
export const STATE_BY_CODE: ReadonlyMap<string, StateInfo> = new Map(
  STATE_CODES.map((s) => [s.code, s]),
);

/** Map normalized state name -> StateInfo for O(1) lookup. */
export const STATE_BY_NAME: ReadonlyMap<string, StateInfo> = new Map(
  STATE_CODES.map((s) => [s.name.toLowerCase().trim(), s]),
);
