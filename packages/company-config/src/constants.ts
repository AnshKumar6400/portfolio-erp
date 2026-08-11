/**
 * Indian GST state codes (01–37 plus UT/special codes) mapped to state names.
 * Source: CBIC GSTIN state code reference.
 */
export const INDIAN_STATE_CODES: Readonly<Record<string, string>> = Object.freeze({
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh (old)',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
  '99': 'Centre Jurisdiction',
});

/**
 * Validates that a state code string is a known Indian GST state code.
 *
 * @param code - The two-digit state code string (e.g. "36").
 * @returns `true` if the code is valid, `false` otherwise.
 */
export function validateStateCode(code: string): boolean {
  return Object.hasOwn(INDIAN_STATE_CODES, code);
}

/**
 * Maps a state code to its human-readable state name.
 *
 * @param code - The two-digit state code string (e.g. "36").
 * @returns The state name, or `undefined` if the code is not found.
 */
export function mapStateCodeToName(code: string): string | undefined {
  return INDIAN_STATE_CODES[code];
}
