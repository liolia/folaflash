export const RECENT_CARD_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** A rolling seven-day window based on creation, unaffected by edits or answers. */
export function isRecentlyAdded(createdAt: string, now: number): boolean {
  const created = Date.parse(createdAt);
  return Number.isFinite(created) && created <= now && now - created < RECENT_CARD_WINDOW_MS;
}
