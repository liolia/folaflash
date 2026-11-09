import test from 'node:test';
import assert from 'node:assert/strict';
import { isRecentlyAdded, RECENT_CARD_WINDOW_MS } from '../src/domain/card-recency.ts';

test('recent creation expires exactly after seven days without calendar or timezone rounding', () => {
  const now = Date.parse('2026-11-07T12:00:00Z');
  const at = (time: number) => new Date(time).toISOString();
  assert.equal(isRecentlyAdded(at(now), now), true);
  assert.equal(isRecentlyAdded(at(now - RECENT_CARD_WINDOW_MS + 1), now), true);
  assert.equal(isRecentlyAdded(at(now - RECENT_CARD_WINDOW_MS), now), false);
  assert.equal(isRecentlyAdded(at(now - RECENT_CARD_WINDOW_MS - 1), now), false);
  assert.equal(isRecentlyAdded('2026-10-31T15:00:00+03:00', now), false);
  assert.equal(isRecentlyAdded(at(now + 1), now), false);
  assert.equal(isRecentlyAdded('invalid date', now), false);
});
