/** How many ticks StatDial's ring is drawn with. */
export const DIAL_TICKS = 72;

/** Ticks to light for `done` of `total`. Rounding never lies at the ends:
 *  the ring is only full when everything is done, and only empty when
 *  nothing is (or there's nothing to do). */
export function dialTicksLit(done: number, total: number): number {
  if (total <= 0 || done <= 0) return 0;
  if (done >= total) return DIAL_TICKS;
  return Math.min(DIAL_TICKS - 1, Math.max(1, Math.round((done / total) * DIAL_TICKS)));
}
