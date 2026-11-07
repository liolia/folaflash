import { invoke } from '@tauri-apps/api/core';
import type { Direction, PracticeItem, ReviewHistory, SessionOptions, SessionView } from '../domain/models';
import { getDatabase } from './database';

export const practiceRepository = {
  latest(): Promise<SessionView | null> { return invoke('latest_practice'); },
  start(options: SessionOptions, items: PracticeItem[]): Promise<SessionView> {
    return invoke('start_practice', { id: crypto.randomUUID(), options, items });
  },
  answer(sessionId: string, cardId: string, outcome: 'correct' | 'skipped'): Promise<SessionView> {
    return invoke('record_practice_answer', { sessionId, cardId, outcome });
  },
  async history(language: string): Promise<ReviewHistory> {
    const db = await getDatabase();
    const sessions = await db.select<Array<{ id: string; number: number; createdAt: string }>>(`
      SELECT s.id, ROW_NUMBER() OVER (ORDER BY s.rowid) AS number, s.created_at AS createdAt
      FROM practice_sessions s WHERE s.deleted_at IS NULL AND json_extract(s.options_json, '$.language') = $1
        AND EXISTS (SELECT 1 FROM answers WHERE session_id = s.id AND deleted_at IS NULL)
      ORDER BY s.rowid`, [language]);
    const rows = await db.select<Array<{ cardId: string; direction: Direction; outcome: 'correct' | 'skipped'; sessionId: string }>>(`
      SELECT a.card_id AS cardId, a.direction, a.outcome, a.session_id AS sessionId
      FROM answers a JOIN practice_sessions s ON s.id = a.session_id
      WHERE a.deleted_at IS NULL AND s.deleted_at IS NULL AND json_extract(s.options_json, '$.language') = $1
      ORDER BY s.rowid, a.rowid`, [language]);
    const numbers = new Map(sessions.map((session) => [session.id, session.number]));
    return { sessions, answers: rows.map(({ sessionId, ...answer }) => ({ ...answer, sessionNumber: numbers.get(sessionId) ?? 0 })) };
  },
};
