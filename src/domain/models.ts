import type { PartOfSpeech } from './parts-of-speech';

// Language codes are intentionally open: adding a language must not change a card.
export type LanguageCode = string;
export interface StudyLanguage {
  code: LanguageCode;
  name: string;
  direction: 'ltr' | 'rtl';
}
export type CardStatus = 'learning' | 'known';
export type Direction = 'to-native' | 'to-foreign';
export type ChinesePrompt = 'pinyin' | 'characters' | 'both';

export interface SyncMetadata {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  revision: number;
}

export interface Card extends SyncMetadata {
  tags?: string[]; // Absent in older saved practice snapshots; equivalent to no tags.
  sourceLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  sourceText: string;
  translations: string[];
  transcription: string | null;
  note: string | null;
  example: string | null;
  status: CardStatus;
  partsOfSpeech: PartOfSpeech[];
  forms: WordForm[];
  assets: CardAsset[];
}

// Script/notation belong to forms, not the shared card schema.
// Chinese: sourceText = 学习, reading = xuéxí, notation = pinyin.
// Japanese can later supply kana/kanji forms through its own language profile.
export interface WordForm extends SyncMetadata {
  cardId: string;
  role: 'alternative' | 'reading';
  text: string;
  script: string | null;
  notation: string | null;
  metadata: Record<string, unknown>;
}

export interface CardAsset extends SyncMetadata {
  cardId: string;
  kind: 'image' | 'audio';
  localPath: string | null;
  remoteId: string | null;
  mimeType: string;
  imageData: string | null;
}

export interface CardDraft {
  tags?: string[];
  id?: string;
  revision?: number;
  sourceLanguage: LanguageCode;
  sourceText: string;
  translations: string[];
  transcription: string;
  reading: string;
  alternatives: string[];
  note: string;
  example: string;
  status: CardStatus;
  partsOfSpeech: PartOfSpeech[];
  imageData: string | null;
}

export interface SessionOptions {
  language: LanguageCode;
  languageName: string;
  writingDirection: 'ltr' | 'rtl';
  direction: Direction;
  size: number;
  showImages: boolean;
  chinesePrompt: ChinesePrompt;
}

export interface AcceptedAnswer {
  text: string;
  kind: 'text' | 'pinyin';
}

export interface PracticeItem {
  cardId: string;
  prompt: string;
  sourceText: string;
  reading: string;
  translations: string[];
  acceptedAnswers: AcceptedAnswer[];
  hasImage: boolean;
}

export interface SessionView {
  id: string;
  options: SessionOptions;
  items: PracticeItem[];
  plannedCount: number;
  answeredCount: number;
  correct: number;
  skipped: number;
  state: 'active' | 'completed' | 'interrupted';
  createdAt: string;
  finishedAt: string | null;
}

export interface ReviewHistory {
  sessions: Array<{ number: number; createdAt: string }>;
  answers: Array<{ cardId: string; direction: Direction; outcome: 'correct' | 'skipped'; sessionNumber: number }>;
}

export interface PracticeSession extends SyncMetadata {
  options: SessionOptions;
  plannedCount: number;
  state: 'active' | 'completed' | 'interrupted';
  finishedAt: string | null;
}

// An incorrect attempt is not an outcome. Only correct/skip are persisted.
export interface Answer extends SyncMetadata {
  sessionId: string;
  cardId: string;
  direction: Direction;
  exerciseKind: string;
  outcome: 'correct' | 'skipped';
}

export interface Preferences {
  activeLanguage: LanguageCode;
  sessionSize: number;
  showImages: boolean;
  chinesePrompt: ChinesePrompt;
}

export const DEFAULT_PREFERENCES: Readonly<Preferences> = {
  activeLanguage: 'en',
  sessionSize: 20,
  showImages: false,
  chinesePrompt: 'both',
};

export interface LibrarySummary {
  total: number;
  learning: number;
  known: number;
}
