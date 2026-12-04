import type { Card, ChinesePrompt, LanguageCode, StudyLanguage } from './models';

export interface PromptVariant {
  id: string;
  labelKey: 'pinyin' | 'characters' | 'both';
}

export interface LanguageProfile {
  code: LanguageCode;
  promptVariants: readonly PromptVariant[];
  getForeignPrompt(card: Card, variant?: string): string;
  getForeignAnswerForms(card: Card): readonly string[];
}

function pinyin(card: Card): string {
  return card.forms.find((form) => form.notation === 'pinyin')?.text ?? '';
}

const english: LanguageProfile = {
  code: 'en',
  promptVariants: [],
  getForeignPrompt: (card) => card.sourceText,
  getForeignAnswerForms: (card) => [
    card.sourceText,
    ...card.forms.filter((form) => form.role === 'alternative').map((form) => form.text),
  ],
};

const chinese: LanguageProfile = {
  code: 'zh',
  promptVariants: [
    { id: 'pinyin', labelKey: 'pinyin' },
    { id: 'characters', labelKey: 'characters' },
    { id: 'both', labelKey: 'both' },
  ],
  getForeignPrompt: (card, variant: ChinesePrompt | string = 'both') => {
    const reading = pinyin(card);
    // An absent reading stays absent: eligibility must filter it before a session.
    if (variant === 'pinyin') return reading;
    if (variant === 'characters') return card.sourceText;
    return [card.sourceText, reading].filter(Boolean).join('\n');
  },
  getForeignAnswerForms: (card) => [card.sourceText, pinyin(card)].filter(Boolean),
};

const generic: LanguageProfile = { ...english, code: '', promptVariants: [] };

export function getLanguageProfile(code: LanguageCode): LanguageProfile {
  if (code === 'zh') return chinese;
  if (code === 'en') return english;
  return { ...generic, code };
}

export const LANGUAGE_CATALOG: readonly StudyLanguage[] = ([
  { code: 'en', name: 'Английский', direction: 'ltr' },
  { code: 'ar', name: 'Арабский', direction: 'rtl' },
  { code: 'zh', name: 'Китайский', direction: 'ltr' },
  { code: 'ja', name: 'Японский', direction: 'ltr' },
  { code: 'fr', name: 'Французский', direction: 'ltr' },
  { code: 'de', name: 'Немецкий', direction: 'ltr' },
  { code: 'es', name: 'Испанский', direction: 'ltr' },
  { code: 'it', name: 'Итальянский', direction: 'ltr' },
  { code: 'ko', name: 'Корейский', direction: 'ltr' },
  { code: 'pt', name: 'Португальский', direction: 'ltr' },
  { code: 'tr', name: 'Турецкий', direction: 'ltr' },
  { code: 'he', name: 'Иврит', direction: 'rtl' },
  { code: 'fa', name: 'Персидский', direction: 'rtl' },
  { code: 'hi', name: 'Хинди', direction: 'ltr' },
] satisfies StudyLanguage[]).sort((a, b) => a.name.localeCompare(b.name, 'ru'));

export function languageMarker(language: StudyLanguage): string {
  if (language.code === 'zh') return '中文';
  if (language.code === 'ar') return 'ع';
  return language.code.startsWith('custom-') ? language.name.slice(0, 2) : language.code.toUpperCase();
}
