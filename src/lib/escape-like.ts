/** `%` and `_` are wildcards to LIKE, so a customer searching for "50%" would
 *  otherwise widen their own search instead of narrowing it. Backslash is
 *  Postgres's default LIKE escape character, which is why it has to be
 *  escaped first — doing it last would double-escape the ones just added.
 *
 *  Shared by every list that searches in SQL (the Order log, Parcels) so the
 *  rule can't be fixed in one and forgotten in the other. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
