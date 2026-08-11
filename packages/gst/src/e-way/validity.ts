/**
 * E-way bill validity calculator.
 *
 * Rules (per Notification 12/2018-CT, as amended):
 *   - Regular cargo (over-dimensional cargo NOT applicable):
 *       0..200 km          -> 1 day
 *       each additional 200 km (or part) -> +1 day
 *   - Over-dimensional cargo (ODC):
 *       0..20 km           -> 1 day
 *       each additional 20 km (or part) -> +1 day
 *
 * One "day" = 00:00 of the next day (per CBIC clarification).
 */

export type VehicleType = 'REGULAR' | 'ODC';

export function computeValidityDays(
  distanceKm: number,
  vehicleType: VehicleType = 'REGULAR',
): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 0;
  const slab = vehicleType === 'ODC' ? 20 : 200;
  return Math.ceil(distanceKm / slab);
}
