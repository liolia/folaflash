import type { SyncMetadata } from '../../domain/models';

export interface Phrase extends SyncMetadata {
  tags?: string[]; // Older drill snapshots do not contain this optional field.
  language: string;
  text: string;
  topic: string;
  grammar: string;
  translation: string;
  reading: string;
  note: string;
}
export type PhraseDraft = Pick<Phrase, 'language' | 'text' | 'topic' | 'grammar' | 'translation' | 'reading' | 'note' | 'tags'> & { id?: string; revision?: number };
export type DrillDisplay = 'single' | 'all';
export interface DrillSession {
  id: string;
  language: string;
  languageName: string;
  writingDirection: 'ltr' | 'rtl';
  display: DrillDisplay;
  phrases: Phrase[];
  state: 'active' | 'completed' | 'interrupted';
  createdAt: string;
  finishedAt: string | null;
}
