import type { BankAccount, CompanyConfig, RegisteredAddress } from './types.js';

/**
 * Formats a raw GSTIN string with visual space separators for display on documents.
 *
 * Segments: 2 (state) | 10 (PAN) | 1 (entity number) | 1 (Z) | 1 (check digit)
 * Output example: "36 AAJCC4328F 1 Z R"
 *
 * @param gstin - A raw 15-character GSTIN string.
 * @returns The GSTIN with spaces at canonical segment boundaries, or the original
 *          string unchanged if it is not exactly 15 characters.
 */
export function formatGSTIN(gstin: string): string {
  if (gstin.length !== 15) return gstin;
  return [
    gstin.slice(0, 2), // state code
    gstin.slice(2, 12), // PAN (10 chars)
    gstin.slice(12, 13), // entity number
    gstin.slice(13, 14), // Z
    gstin.slice(14), // check digit
  ].join(' ');
}

/**
 * Formats a bank account for display on invoice footers.
 *
 * @param account - The primary bank account object.
 * @returns A multi-line string with bank name, account number, IFSC, and type.
 *
 * @example
 * // => "Kotak Mahindra Bank\nA/c: 5545498909\nIFSC: KKBK0007461\nType: Current"
 */
export function formatBankAccount(account: Readonly<BankAccount>): string {
  const lines: string[] = [
    account.bankName,
    `A/c: ${account.accountNumber}`,
    `IFSC: ${account.ifsc}`,
    `Type: ${account.accountType}`,
  ];
  if (account.branch) lines.push(`Branch: ${account.branch}`);
  if (account.swift) lines.push(`SWIFT: ${account.swift}`);
  return lines.join('\n');
}

/**
 * Formats the registered address as multiple display lines.
 *
 * @param address - The registeredAddress object from company config.
 * @returns An array of non-empty strings, each representing one line.
 *
 * @example
 * // => [
 * //   "6-3-628/7/1, Anand Nagar Colony",
 * //   "Hyderabad, Telangana – 500004",
 * //   "India"
 * // ]
 */
export function formatRegisteredAddressMultiline(
  address: Readonly<RegisteredAddress>,
): ReadonlyArray<string> {
  const lines: string[] = [];

  if (address.line1) lines.push(address.line1);
  if (address.line2) lines.push(address.line2);

  const cityStatePinParts: string[] = [address.city];
  if (address.state) cityStatePinParts.push(address.state);
  if (address.pincode) cityStatePinParts.push(`– ${address.pincode}`);
  lines.push(cityStatePinParts.join(', '));

  if (address.country) lines.push(address.country);

  return lines.filter((l) => l.trim().length > 0);
}

/**
 * Formats the registered address as a single comma-separated line.
 *
 * @param address - The registeredAddress object from company config.
 * @returns A single-line string representation of the address.
 */
export function formatRegisteredAddressOneLine(address: Readonly<RegisteredAddress>): string {
  return formatRegisteredAddressMultiline(address).join(', ');
}

/**
 * Formats the company header block as it would appear on a letterhead:
 * trade name, legal name, address lines, GSTIN, CIN, PAN, contact.
 *
 * @param config - A loaded CompanyConfig.
 * @returns An array of display lines for the letterhead header.
 */
export function formatLetterheadHeader(config: Readonly<CompanyConfig>): ReadonlyArray<string> {
  return [
    config.legalEntity.tradeName,
    config.legalEntity.name,
    ...formatRegisteredAddressMultiline(config.registeredAddress),
    `GSTIN: ${formatGSTIN(config.gst.gstin)}`,
    `CIN: ${config.legalEntity.cin}`,
    `PAN: ${config.legalEntity.pan}`,
    `Tel: ${config.contact.phone}  |  ${config.contact.primaryEmail}`,
    config.contact.website,
  ];
}
