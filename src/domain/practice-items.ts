import type { Card, PracticeItem, SessionOptions } from './models';
import { translationAnswers } from './translation-answers.ts';

export function makePracticeItem(card: Card, options: SessionOptions): PracticeItem | null {
  const reading = card.forms.find((form) => form.role === 'reading' && (card.sourceLanguage !== 'zh' || form.notation === 'pinyin'))?.text ?? '';
  const translations = card.translations.filter((text) => text.trim());
  const chinese = card.sourceLanguage === 'zh';
  if (!card.sourceText.trim() || !translations.length || card.deletedAt) return null;
  if (options.direction === 'to-native' && chinese && options.chinesePrompt === 'pinyin' && !reading) return null;
  const foreignPrompt = chinese && options.chinesePrompt === 'pinyin' ? reading
    : chinese && options.chinesePrompt === 'both' ? [card.sourceText, reading].filter(Boolean).join('\n')
    : card.sourceText;
  return {
    cardId: card.id,
    prompt: options.direction === 'to-native' ? foreignPrompt : translations[0],
    sourceText: card.sourceText,
    reading,
    translations,
    acceptedAnswers: options.direction === 'to-native'
      ? translations.flatMap(translationAnswers).map((text) => ({ text, kind: 'text' as const }))
      : [
        { text: card.sourceText, kind: 'text' as const },
        ...card.forms.filter((form) => form.role === 'alternative').map((form) => ({ text: form.text, kind: 'text' as const })),
        ...(chinese && reading ? [{ text: reading, kind: 'pinyin' as const }] : []),
      ],
    hasImage: card.assets.some((asset) => asset.kind === 'image'),
  };
}
