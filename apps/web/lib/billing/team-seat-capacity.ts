/**
 * The one-line notice for a workspace whose purchased seats are fewer than the
 * seats in use. Entitlement then seats the owner and the earliest members up to
 * the purchased count, so the members page and the workspace console say so.
 */
export function overCapacitySeatNotice(
  seatsInUse: number | null | undefined,
  licensedSeats: number | null | undefined,
): string | null {
  if (typeof seatsInUse !== 'number' || typeof licensedSeats !== 'number') return null;
  if (seatsInUse <= licensedSeats) return null;
  return `${seatsInUse} of ${licensedSeats} seats in use. Members past ${licensedSeats} have no seat until you free seats or buy more.`;
}
