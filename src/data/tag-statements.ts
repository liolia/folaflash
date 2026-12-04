import type { Card } from '../domain/models';
import type { Phrase } from '../features/drilling/models';
import { changeTags, normalizeTags } from '../domain/tags';
import type { TagOperation } from '../domain/tags';

/** One guarded parent-only update. No translations, dates of creation or answers change. */
export function tagStatement(kind: 'cards' | 'phrases', items: readonly (Card | Phrase)[], changes: readonly string[], operation: TagOperation) {
  const unique = [...new Map(items.map((item) => [item.id, item])).values()];
  const language = (item: Card | Phrase) => 'sourceLanguage' in item ? item.sourceLanguage : item.language;
  if (!unique.length || !normalizeTags(changes).length || !['add', 'remove'].includes(operation)
    || unique.some((item) => !item.id || item.deletedAt || !Number.isInteger(item.revision) || item.revision < 1 || language(item) !== language(unique[0])
      || (kind === 'cards' ? !('targetLanguage' in item) || item.targetLanguage !== (unique[0] as Card).targetLanguage : !('language' in item)))) throw new Error('Invalid tag selection');
  const payload = JSON.stringify(unique.map((item) => ({ id: item.id, revision: item.revision, language: language(item),
    target: 'targetLanguage' in item ? item.targetLanguage : '', tagsJson: JSON.stringify(changeTags(item.tags, changes, operation)) })));
  const table = kind === 'cards' ? 'cards' : 'drill_phrases';
  const targetGuard = kind === 'cards' ? ", target_language" : '';
  const targetValue = kind === 'cards' ? ", json_extract(value, '$.target')" : '';
  return { sql: `UPDATE ${table} SET updated_at = $1,
    tags_json = (SELECT json_extract(value, '$.tagsJson') FROM json_each($2) WHERE json_extract(value, '$.id') = ${table}.id), revision = revision + 1 WHERE deleted_at IS NULL
    AND (id, revision, source_language${targetGuard}) IN (SELECT json_extract(value, '$.id'), json_extract(value, '$.revision'), json_extract(value, '$.language')${targetValue} FROM json_each($2))`,
    values: [new Date().toISOString(), payload], expectedRows: unique.length };
}
