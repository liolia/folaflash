import type { Phrase, PhraseDraft } from './models';
import { wordKey } from '../../domain/import.ts';
import { hasTags } from '../../domain/tags.ts';

export function emptyPhrase(language: string): PhraseDraft {
  return { language, text: '', topic: '', grammar: '', translation: '', reading: '', note: '', tags: [] };
}
export function validPhrase(phrase: PhraseDraft): boolean {
  return Boolean(phrase.language && phrase.text.trim() && phrase.text.length <= 2000
    && phrase.topic.length <= 120 && phrase.grammar.length <= 160
    && phrase.translation.length <= 2000 && phrase.reading.length <= 2000 && phrase.note.length <= 5000);
}
/** A line is a phrase: do not split punctuation, dashes or translations. */
export function parsePhrases(text: string): string[] {
  return text.replace(/^\uFEFF/u, '').split(/\r\n?|\n/u).map((line) => line.trim()).filter(Boolean);
}
export function phraseLabels(phrases: readonly Phrase[], field: 'topic' | 'grammar'): string[] {
  const labels = new Map<string, string>();
  for (const phrase of phrases) if (phrase[field].trim()) labels.set(wordKey(phrase[field]), phrase[field].trim());
  return [...labels.values()].sort((a, b) => a.localeCompare(b, 'ru'));
}
export function filterPhrases(phrases: readonly Phrase[], topic: string, grammar: string, tags: readonly string[] = []): Phrase[] {
  return phrases.filter((phrase) => !phrase.deletedAt && (!topic || wordKey(phrase.topic) === wordKey(topic))
    && (!grammar || wordKey(phrase.grammar) === wordKey(grammar)) && hasTags(phrase, tags));
}
export function selectDrillPhrases(phrases: readonly Phrase[], size: number, random: () => number = Math.random): Phrase[] {
  const unique = [...new Map(phrases.filter((phrase) => !phrase.deletedAt).map((phrase) => [phrase.id, phrase])).values()];
  for (let i = unique.length - 1; i > 0; i--) {
    const j = Math.floor(Math.max(0, Math.min(1 - Number.EPSILON, random())) * (i + 1));
    [unique[i], unique[j]] = [unique[j], unique[i]];
  }
  return unique.slice(0, Math.max(0, size));
}
