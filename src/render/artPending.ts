/**
 * Species whose art has not landed yet. preloadSprites requests none of their Baby, Adult or egg sheets, so an
 * offline app makes no failing request, and the art tests skip them. Every species has its art now, so the set is
 * empty; it stays so that a species can ship before its art. It lives in its own module so that tests can inject
 * a pending species.
 */
export const ART_PENDING: ReadonlySet<string> = new Set<string>();
