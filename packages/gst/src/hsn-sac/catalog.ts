/**
 * Curated HSN/SAC catalog focused on electronics manufacturing services
 * (Caropet / RAPID CIRCUITRY use case). Not exhaustive — extend per item master.
 *
 * Disclosure rules (CBIC, FY 2026-27):
 *   - AATO  <= Rs 5 cr  : 4 digits mandatory on B2B; optional on B2C.
 *   - AATO  >  Rs 5 cr  : 6 digits mandatory on B2B + B2C.
 *   - Exports          : 8 digits mandatory.
 *
 * `defaultRate` is the headline GST rate; sectoral notifications may differ.
 */

export type CatalogKind = 'HSN' | 'SAC';

export interface CatalogEntry {
  kind: CatalogKind;
  /** Full code as registered (4/6/8 digits for HSN, 6 for SAC). */
  code: string;
  /** Short display label. */
  label: string;
  /** Long-form description from CBIC schedule. */
  description: string;
  /** GST rate in percent (e.g. 18). */
  defaultRate: number;
  /** Optional cess rate (compensation cess), percent. */
  cessRate?: number;
  /** Display chunks per turnover bracket. */
  display: { four?: string; six?: string; eight?: string };
}

export const HSN_SAC_CATALOG: readonly CatalogEntry[] = [
  // --- Goods (HSN) ---
  {
    kind: 'HSN',
    code: '85340000',
    label: 'PCB (bare board)',
    description:
      'Printed circuits — bare boards, single, double, or multilayer FR4 / aluminum / flex.',
    defaultRate: 18,
    display: { four: '8534', six: '853400', eight: '85340000' },
  },
  {
    kind: 'HSN',
    code: '85371000',
    label: 'PCBA — control panels',
    description:
      'Boards, panels, and consoles equipped with apparatus for electric control or distribution; voltage <= 1000V.',
    defaultRate: 18,
    display: { four: '8537', six: '853710', eight: '85371000' },
  },
  {
    kind: 'HSN',
    code: '85423100',
    label: 'Microcontrollers / SoC',
    description:
      'Electronic integrated circuits — processors and controllers (microcontrollers, SoCs).',
    defaultRate: 18,
    display: { four: '8542', six: '854231', eight: '85423100' },
  },
  {
    kind: 'HSN',
    code: '85423900',
    label: 'Electronic ICs (other)',
    description:
      'Electronic integrated circuits — other (memory, analog, mixed-signal not elsewhere specified).',
    defaultRate: 18,
    display: { four: '8542', six: '854239', eight: '85423900' },
  },
  {
    kind: 'HSN',
    code: '85411000',
    label: 'Diodes',
    description: 'Diodes other than photosensitive or LED diodes.',
    defaultRate: 18,
    display: { four: '8541', six: '854110', eight: '85411000' },
  },
  {
    kind: 'HSN',
    code: '85414100',
    label: 'LEDs',
    description: 'Light-emitting diodes (LED), including LED modules.',
    defaultRate: 12,
    display: { four: '8541', six: '854141', eight: '85414100' },
  },
  {
    kind: 'HSN',
    code: '85044090',
    label: 'Power supply units',
    description: 'Static converters — switching mode power supplies and similar.',
    defaultRate: 18,
    display: { four: '8504', six: '850440', eight: '85044090' },
  },
  {
    kind: 'HSN',
    code: '85176290',
    label: 'IoT modules',
    description:
      'Machines for reception/conversion of voice, image, or other data — IoT, Wi-Fi, BLE, LoRa, NB-IoT modules.',
    defaultRate: 18,
    display: { four: '8517', six: '851762', eight: '85176290' },
  },

  // --- Services (SAC) ---
  {
    kind: 'SAC',
    code: '998314',
    label: 'IT design / consulting',
    description:
      'Information technology consulting and support services — system design, software development, firmware engineering.',
    defaultRate: 18,
    display: { six: '998314' },
  },
  {
    kind: 'SAC',
    code: '998313',
    label: 'IT installation',
    description: 'Information technology installation, integration and configuration services.',
    defaultRate: 18,
    display: { six: '998313' },
  },
  {
    kind: 'SAC',
    code: '998739',
    label: 'Manufacturing support',
    description:
      'Maintenance and repair services of other machinery and equipment — manufacturing support / contract assembly.',
    defaultRate: 18,
    display: { six: '998739' },
  },
  {
    kind: 'SAC',
    code: '997212',
    label: 'Rental of premises',
    description: 'Rental or leasing services involving own or leased non-residential property.',
    defaultRate: 18,
    display: { six: '997212' },
  },
] as const;

export const CATALOG_BY_CODE: ReadonlyMap<string, CatalogEntry> = new Map(
  HSN_SAC_CATALOG.map((e) => [e.code, e]),
);
