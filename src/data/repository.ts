import { invoke } from '@tauri-apps/api/core';
import type { Card, CardAsset, CardDraft, CardStatus, ChinesePrompt, LanguageCode, LibrarySummary, Preferences, StudyLanguage, SyncMetadata, WordForm } from '../domain/models';
import { DEFAULT_PREFERENCES } from '../domain/models';
import { validateDraft } from '../domain/card-draft';
import { wordKey, MAX_IMPORT_ROWS } from '../domain/import';
import type { PartOfSpeech } from '../domain/parts-of-speech';
import { requireConnection } from '../platform/network';
import { getDatabase } from './database';
import { normalizeTags, readTags } from '../domain/tags';
import type { TagOperation } from '../domain/tags';
import { tagStatement } from './tag-statements';

export interface LocalRepository {
  getLanguages(): Promise<StudyLanguage[]>;
  addLanguage(language: StudyLanguage): Promise<void>;
  deleteLanguage(code: string): Promise<void>;
  getSummary(language: LanguageCode, targetLanguage?: LanguageCode): Promise<LibrarySummary>;
  getCards(language: LanguageCode): Promise<Card[]>;
  getImageData(cardId: string): Promise<string | null>;
  saveCards(drafts: CardDraft[], activateLanguage?: boolean): Promise<void>;
  setCardStatus(card: Card, status: CardStatus): Promise<void>;
  deleteCard(card: Card): Promise<void>;
  deleteCards(cards: Card[]): Promise<void>;
  updateTags(cards: Card[], tags: string[], operation: TagOperation): Promise<void>;
  getPreferences(): Promise<Preferences>;
  setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]): Promise<void>;
}

export class ConflictError extends Error {}
export class DuplicateLanguageError extends Error {}

interface Statement { sql: string; values: unknown[]; expectedRows?: number }
const statement = (sql: string, values: unknown[], expectedRows?: number): Statement => ({ sql, values, expectedRows });
const syncColumns = 'id, created_at AS createdAt, updated_at AS updatedAt, deleted_at AS deletedAt, revision';
const cardScope = "card_id IN (SELECT id FROM cards WHERE source_language = $1 AND target_language = 'ru' AND deleted_at IS NULL) AND deleted_at IS NULL";
const chinesePrompts: readonly ChinesePrompt[] = ['pinyin', 'characters', 'both'];

async function transaction(statements: Statement[]): Promise<void> {
  try { await invoke('execute_transaction', { statements }); }
  catch (error) {
    if (String(error).includes('This card has changed')) throw new ConflictError('conflict');
    throw error;
  }
}

export const repository: LocalRepository = {
  async getLanguages() {
    const db = await getDatabase();
    return db.select<StudyLanguage[]>("SELECT code, name, direction FROM study_languages WHERE deleted_at IS NULL ORDER BY created_at, rowid");
  },

  async addLanguage(language) {
    await requireConnection();
    const name = language.name.trim().replace(/\s+/gu, ' ');
    if (!name || name.length > 80 || !language.code || !['ltr', 'rtl'].includes(language.direction)) throw new Error('Invalid language');
    const db = await getDatabase();
    const exists = await db.select<Array<{ code: string }>>('SELECT code FROM study_languages WHERE deleted_at IS NULL AND (code = $1 OR name_key = $2)', [language.code, wordKey(name)]);
    if (exists.length) throw new DuplicateLanguageError('duplicate-language');
    const stamp = new Date().toISOString();
    await transaction([
      statement(`INSERT INTO study_languages (code, name, name_key, direction, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $5)
        ON CONFLICT(code) DO UPDATE SET name = excluded.name, name_key = excluded.name_key, direction = excluded.direction,
          deleted_at = NULL, updated_at = excluded.updated_at, revision = study_languages.revision + 1
        WHERE study_languages.deleted_at IS NOT NULL`, [language.code, name, wordKey(name), language.direction, stamp], 1),
      statement("INSERT INTO settings (key, value, updated_at) VALUES ('activeLanguage', $1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [language.code, stamp]),
    ]);
  },

  async deleteLanguage(code) {
    await requireConnection();
    await invoke('delete_language', { code });
  },

  async getSummary(language, targetLanguage = 'ru') {
    const db = await getDatabase();
    const rows = await db.select<LibrarySummary[]>(`
      SELECT COUNT(*) AS total,
        COALESCE(SUM(status = 'learning'), 0) AS learning,
        COALESCE(SUM(status = 'known'), 0) AS known
      FROM cards WHERE deleted_at IS NULL AND source_language = $1 AND target_language = $2
    `, [language, targetLanguage]);
    return rows[0] ?? { total: 0, learning: 0, known: 0 };
  },

  async getCards(language) {
    const db = await getDatabase();
    const cards = await db.select<Array<Omit<Card, 'translations' | 'forms' | 'assets' | 'partsOfSpeech' | 'tags'> & { tagsJson: string }>>(`
      SELECT ${syncColumns}, source_language AS sourceLanguage, target_language AS targetLanguage,
        source_text AS sourceText, transcription, note, example, status, tags_json AS tagsJson
      FROM cards WHERE source_language = $1 AND target_language = 'ru' AND deleted_at IS NULL
      ORDER BY created_at DESC, rowid DESC`, [language]);
    if (!cards.length) return [];
    const [translations, forms, assets, partsOfSpeech] = await Promise.all([
      db.select<Array<SyncMetadata & { cardId: string; text: string }>>(`SELECT ${syncColumns}, card_id AS cardId, text FROM translations WHERE ${cardScope} ORDER BY sort_order, rowid`, [language]),
      db.select<Array<Omit<WordForm, 'metadata'> & { metadataJson: string }>>(`SELECT ${syncColumns}, card_id AS cardId, role, text, script, notation, metadata_json AS metadataJson FROM word_forms WHERE ${cardScope} ORDER BY rowid`, [language]),
      db.select<CardAsset[]>(`SELECT ${syncColumns}, card_id AS cardId, kind, local_path AS localPath, remote_id AS remoteId, mime_type AS mimeType, NULL AS imageData FROM card_assets WHERE ${cardScope}`, [language]),
      db.select<Array<{ cardId: string; partOfSpeech: PartOfSpeech }>>(`SELECT card_id AS cardId, part_of_speech AS partOfSpeech FROM card_parts_of_speech WHERE ${cardScope} ORDER BY rowid`, [language]),
    ]);
    return cards.map(({ tagsJson, ...card }) => ({
      ...card,
      tags: readTags(tagsJson),
      translations: translations.filter((value) => value.cardId === card.id).map((value) => value.text),
      forms: forms.filter((value) => value.cardId === card.id).map(({ metadataJson, ...value }) => ({ ...value, metadata: JSON.parse(metadataJson) as Record<string, unknown> })),
      assets: assets.filter((value) => value.cardId === card.id),
      partsOfSpeech: partsOfSpeech.filter((value) => value.cardId === card.id).map((value) => value.partOfSpeech),
    }));
  },

  async getImageData(cardId) {
    const db = await getDatabase();
    const images = await db.select<Array<{ imageData: string | null }>>("SELECT image_data AS imageData FROM card_assets WHERE card_id = $1 AND kind = 'image' AND deleted_at IS NULL LIMIT 1", [cardId]);
    return images[0]?.imageData ?? null;
  },

  async saveCards(drafts, activateLanguage = false) {
    await requireConnection();
    if (!drafts.length || drafts.length > MAX_IMPORT_ROWS || drafts.some((draft) => !validateDraft(draft))) throw new Error('Invalid cards');
    const stamp = new Date().toISOString();
    const statements: Statement[] = [];
    for (const draft of drafts) {
      const id = draft.id ?? crypto.randomUUID();
      const values = [draft.sourceLanguage, draft.sourceText.trim(), draft.transcription.trim() || null, draft.note.trim() || null, draft.example.trim() || null, draft.status, stamp];
      const tagsJson = JSON.stringify(normalizeTags(draft.tags));
      if (draft.id) {
        statements.push(statement(`UPDATE cards SET source_language = $1, source_text = $2, transcription = $3,
          note = $4, example = $5, status = $6, updated_at = $7, revision = revision + 1, tags_json = $8
          WHERE id = $9 AND revision = $10 AND deleted_at IS NULL`, [...values, tagsJson, id, draft.revision], 1));
        for (const table of ['translations', 'word_forms', 'card_parts_of_speech']) statements.push(statement(`UPDATE ${table} SET deleted_at = $1, updated_at = $1, revision = revision + 1 WHERE card_id = $2 AND deleted_at IS NULL`, [stamp, id]));
      } else {
        statements.push(statement(`INSERT INTO cards (source_language, source_text, transcription, note, example, status, created_at, updated_at, id, target_language, tags_json)
          SELECT $1, $2, $3, $4, $5, $6, $7, $7, $8, 'ru', $9
          WHERE EXISTS (SELECT 1 FROM study_languages WHERE code = $1 AND deleted_at IS NULL)`, [...values, id, tagsJson], 1));
      }
      [...new Set(draft.translations.map((value) => value.trim()).filter(Boolean))].forEach((text, order) => {
        statements.push(statement('INSERT INTO translations (id, card_id, text, sort_order, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $5)', [crypto.randomUUID(), id, text, order, stamp], 1));
      });
      for (const partOfSpeech of new Set(draft.partsOfSpeech)) {
        statements.push(statement('INSERT INTO card_parts_of_speech (id, card_id, part_of_speech, created_at, updated_at) VALUES ($1, $2, $3, $4, $4)', [crypto.randomUUID(), id, partOfSpeech, stamp], 1));
      }
      const forms = [
        ...(draft.reading.trim() ? [{ text: draft.reading.trim(), role: 'reading', notation: draft.sourceLanguage === 'zh' ? 'pinyin' : null }] : []),
        ...draft.alternatives.map((text) => ({ text: text.trim(), role: 'alternative', notation: null })).filter((form) => form.text),
      ];
      for (const form of forms) statements.push(statement('INSERT INTO word_forms (id, card_id, text, role, notation, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $6)', [crypto.randomUUID(), id, form.text, form.role, form.notation, stamp], 1));
      const oldImage = draft.id ? await repository.getImageData(id) : null;
      if (oldImage !== draft.imageData) {
        statements.push(statement("UPDATE card_assets SET deleted_at = $1, updated_at = $1, image_data = NULL, revision = revision + 1 WHERE card_id = $2 AND kind = 'image' AND deleted_at IS NULL", [stamp, id]));
        if (draft.imageData) {
          const mime = draft.imageData.slice(5, draft.imageData.indexOf(';'));
          statements.push(statement("INSERT INTO card_assets (id, card_id, kind, mime_type, image_data, created_at, updated_at) VALUES ($1, $2, 'image', $3, $4, $5, $5)", [crypto.randomUUID(), id, mime, draft.imageData, stamp], 1));
        }
      }
    }
    if (activateLanguage) statements.push(statement("INSERT INTO settings (key, value, updated_at) VALUES ('activeLanguage', $1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [drafts[0].sourceLanguage, stamp]));
    await transaction(statements);
  },

  async setCardStatus(card, status) {
    await requireConnection();
    await transaction([statement('UPDATE cards SET status = $1, updated_at = $2, revision = revision + 1 WHERE id = $3 AND revision = $4 AND deleted_at IS NULL', [status, new Date().toISOString(), card.id, card.revision], 1)]);
  },

  async updateTags(cards, tags, operation) {
    await requireConnection();
    await transaction([tagStatement('cards', cards, tags, operation)]);
  },

  async deleteCard(card) {
    await repository.deleteCards([card]);
  },

  async deleteCards(cards) {
    await requireConnection();
    const unique = [...new Map(cards.map((card) => [card.id, card])).values()];
    if (!unique.length || unique.some((card) => !card.id || !Number.isInteger(card.revision) || card.revision < 1
      || card.sourceLanguage !== unique[0].sourceLanguage || card.targetLanguage !== unique[0].targetLanguage)) throw new Error('Invalid card selection');
    const stamp = new Date().toISOString();
    const selection = JSON.stringify(unique.map(({ id, revision, sourceLanguage, targetLanguage }) => ({ id, revision, sourceLanguage, targetLanguage })));
    // One guarded transaction: a changed/deleted card rolls back the entire selection.
    // JSON keeps both parameter count and statement count independent of library size.
    await transaction([
      statement(`UPDATE cards SET deleted_at = $1, updated_at = $1, revision = revision + 1
        WHERE deleted_at IS NULL AND (id, revision, source_language, target_language) IN (
          SELECT json_extract(value, '$.id'), json_extract(value, '$.revision'), json_extract(value, '$.sourceLanguage'), json_extract(value, '$.targetLanguage')
          FROM json_each($2))`, [stamp, selection], unique.length),
      ...['translations', 'word_forms', 'card_assets', 'card_parts_of_speech'].map((table) => statement(`UPDATE ${table} SET deleted_at = $1, updated_at = $1, revision = revision + 1${table === 'card_assets' ? ', image_data = NULL' : ''}
        WHERE card_id IN (SELECT json_extract(value, '$.id') FROM json_each($2)) AND deleted_at IS NULL`, [stamp, selection])),
    ]);
  },

  async getPreferences() {
    const db = await getDatabase();
    const rows = await db.select<Array<{ key: string; value: string }>>('SELECT key, value FROM settings');
    const values = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    const size = Number(values.sessionSize);
    return {
      activeLanguage: values.activeLanguage || DEFAULT_PREFERENCES.activeLanguage,
      sessionSize: Number.isInteger(size) && size > 0 && size <= 200 ? size : DEFAULT_PREFERENCES.sessionSize,
      showImages: values.showImages === 'true',
      chinesePrompt: chinesePrompts.includes(values.chinesePrompt as ChinesePrompt) ? values.chinesePrompt as ChinesePrompt : DEFAULT_PREFERENCES.chinesePrompt,
    };
  },

  async setPreference(key, value) {
    const db = await getDatabase();
    await db.execute(`INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, [key, String(value), new Date().toISOString()]);
  },
};
