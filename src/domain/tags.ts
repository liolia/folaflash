export interface Tagged { tags?: readonly string[] }
export type TagOperation = 'add' | 'remove';
export function cleanTag(value: string): string { return value.normalize('NFC').trim().replace(/\s+/gu, ' '); }
export function tagKey(value: string): string { return cleanTag(value).toLocaleLowerCase('ru'); }
export function normalizeTags(values: readonly string[] = []): string[] {
  const found = new Map<string, string>();
  for (const raw of values) {
    const tag = cleanTag(raw);
    if (tag && !found.has(tagKey(tag))) found.set(tagKey(tag), tag);
  }
  return [...found.values()];
}
export function readTags(json: string): string[] {
  const values: unknown = JSON.parse(json);
  return normalizeTags(Array.isArray(values) ? values.filter((value): value is string => typeof value === 'string') : []);
}
export function availableTags(items: readonly Tagged[]): string[] {
  return normalizeTags(items.flatMap((item) => item.tags ?? [])).sort((a, b) => a.localeCompare(b, 'ru'));
}
export function hasTags(item: Tagged, selected: readonly string[]): boolean {
  const keys = new Set((item.tags ?? []).map(tagKey));
  return selected.every((tag) => keys.has(tagKey(tag)));
}
export function changeTags(existing: readonly string[] = [], changes: readonly string[], operation: TagOperation): string[] {
  if (operation === 'add') return normalizeTags([...existing, ...changes]);
  const removed = new Set(changes.map(tagKey));
  return normalizeTags(existing).filter((tag) => !removed.has(tagKey(tag)));
}
