import type { Card, Direction, ReviewHistory } from './models';

/** Starting values for real-world tuning. No calendar deadlines. */
export const DEFAULT_REVIEW_POLICY = {
  newWeight: 6,
  successDecay: 1.4,
  skippedWeight: 9,
  followUpSessions: 3,
  gapGrowth: 0.25,
  knownAfterSessions: 8,
  knownWeight: 0.2,
  maxKnownPerSession: 1,
};

export function selectPracticeCards(
  cards: readonly Card[], history: ReviewHistory, direction: Direction, limit = 20,
  random: () => number = Math.random, policy = DEFAULT_REVIEW_POLICY,
): Card[] {
  if (!Number.isInteger(limit) || limit < 1) return [];
  const sessionCount = history.sessions.length;
  const sorted = [...cards].filter((card) => !card.deletedAt)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const scored = sorted.flatMap((card, rank) => {
    const all = history.answers.filter((answer) => answer.cardId === card.id);
    const answers = all.filter((answer) => answer.direction === direction);
    const last = answers[answers.length - 1];
    const lastSeen = Math.max(0, ...all.map((answer) => answer.sessionNumber));
    const knownAnchor = history.sessions.filter((session) => session.createdAt <= card.updatedAt).length;
    if (card.status === 'known' && sessionCount - Math.max(knownAnchor, lastSeen) < policy.knownAfterSessions) return [];
    const correct = answers.filter((answer) => answer.outcome === 'correct').length;
    const gap = last ? Math.max(0, sessionCount - last.sessionNumber) : sessionCount;
    let weight = answers.length ? (1 + gap * policy.gapGrowth) / Math.pow(1 + correct, policy.successDecay)
      : policy.newWeight / (1 + rank * 0.04);
    if (last?.outcome === 'skipped') weight += policy.skippedWeight / (1 + gap / policy.followUpSessions);
    if (card.status === 'known') weight *= policy.knownWeight;
    return [{ card, weight, unseen: answers.length === 0 }];
  });
  const result: Card[] = [];
  // Start with the newest unseen studying card; subsequent selection mixes history.
  const first = scored.findIndex((item) => item.unseen && item.card.status === 'learning');
  if (first >= 0) result.push(scored.splice(first, 1)[0].card);
  let knownCount = 0;
  while (result.length < limit && scored.length) {
    const total = scored.reduce((sum, item) => sum + item.weight, 0);
    let cursor = Math.max(0, Math.min(1 - Number.EPSILON, random())) * total;
    let selected = scored.length - 1;
    for (let index = 0; index < scored.length; index++) {
      cursor -= scored[index].weight;
      if (cursor < 0) { selected = index; break; }
    }
    const item = scored.splice(selected, 1)[0];
    if (item.card.status === 'known') {
      if (knownCount >= policy.maxKnownPerSession) continue;
      knownCount++;
    }
    result.push(item.card);
  }
  return result;
}
