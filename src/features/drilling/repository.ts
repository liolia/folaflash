import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { getDatabase } from '../../data/database';
import { ConflictError } from '../../data/repository';
import { requireConnection } from '../../platform/network';
import type { DrillDisplay, DrillSession, Phrase, PhraseDraft } from './models';
import { validPhrase } from './domain';
import { normalizeTags, readTags } from '../../domain/tags';
import type { TagOperation } from '../../domain/tags';
import { tagStatement } from '../../data/tag-statements';

interface Statement { sql: string; values: unknown[]; expectedRows?: number }
async function write(statements: Statement[]) {
  try { await invoke('execute_transaction', { statements }); }
  catch (reason) { if (String(reason).includes('This card has changed')) throw new ConflictError('conflict'); throw reason; }
  await emit('phrases-updated').catch(() => {});
}
export const phraseRepository = {
  async list(language: string): Promise<Phrase[]> {
    const db = await getDatabase();
    const rows = await db.select<Array<Omit<Phrase, 'tags'> & { tagsJson: string }>>(`SELECT id, source_language AS language, text, topic, grammar_section AS grammar, translation, reading, note, tags_json AS tagsJson,
      created_at AS createdAt, updated_at AS updatedAt, deleted_at AS deletedAt, revision
      FROM drill_phrases WHERE source_language = $1 AND deleted_at IS NULL ORDER BY created_at DESC, rowid DESC`, [language]);
    return rows.map(({ tagsJson, ...phrase }) => ({ ...phrase, tags: readTags(tagsJson) }));
  },
  async save(drafts: PhraseDraft[]): Promise<void> {
    await requireConnection();
    if (!drafts.length || drafts.length > 500 || drafts.some((draft) => !validPhrase(draft))) throw new Error('Invalid phrases');
    const stamp = new Date().toISOString();
    await write(drafts.map((draft): Statement => {
      const values = [draft.language, draft.text.trim(), draft.topic.trim(), draft.grammar.trim(), draft.translation.trim(), draft.reading.trim(), draft.note.trim(), stamp];
      const tagsJson = JSON.stringify(normalizeTags(draft.tags));
      return draft.id ? {
        sql: `UPDATE drill_phrases SET source_language = $1, text = $2, topic = $3, grammar_section = $4, translation = $5, reading = $6,
          note = $7, updated_at = $8, revision = revision + 1, tags_json = $9 WHERE id = $10 AND revision = $11 AND deleted_at IS NULL
          AND EXISTS(SELECT 1 FROM study_languages WHERE code = $1 AND deleted_at IS NULL)`,
        values: [...values, tagsJson, draft.id, draft.revision], expectedRows: 1,
      } : {
        sql: `INSERT INTO drill_phrases (source_language, text, topic, grammar_section, translation, reading, note, created_at, updated_at, id, tags_json)
          SELECT $1, $2, $3, $4, $5, $6, $7, $8, $8, $9, $10 WHERE EXISTS(SELECT 1 FROM study_languages WHERE code = $1 AND deleted_at IS NULL)`,
        values: [...values, crypto.randomUUID(), tagsJson], expectedRows: 1,
      };
    }));
  },
  async updateTags(phrases: Phrase[], tags: string[], operation: TagOperation): Promise<void> {
    await requireConnection();
    await write([tagStatement('phrases', phrases, tags, operation)]);
  },
  async remove(phrase: Phrase): Promise<void> {
    await requireConnection();
    await write([{ sql: 'UPDATE drill_phrases SET deleted_at = $1, updated_at = $1, revision = revision + 1 WHERE id = $2 AND revision = $3 AND deleted_at IS NULL',
      values: [new Date().toISOString(), phrase.id, phrase.revision], expectedRows: 1 }]);
  },
};
export const drillRepository = {
  latest(): Promise<DrillSession | null> { return invoke('latest_drill'); },
  start(language: string, phraseIds: string[], display: DrillDisplay): Promise<DrillSession> {
    return invoke('start_drill', { language, phraseIds, display });
  },
  finish(completed: boolean, sessionId?: string): Promise<void> { return invoke('close_drill', { completed, sessionId: sessionId ?? null }); },
  open(): Promise<void> { return invoke('open_drill'); },
};
