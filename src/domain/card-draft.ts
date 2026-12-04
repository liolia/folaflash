import type { Card, CardDraft } from './models';
import { PARTS_OF_SPEECH } from './parts-of-speech';

export function cardToDraft(card: Card): CardDraft {
  return {
    id: card.id, revision: card.revision, sourceLanguage: card.sourceLanguage,
    sourceText: card.sourceText, translations: [...card.translations],
    transcription: card.transcription ?? '',
    reading: card.forms.find((form) => form.role === 'reading')?.text ?? '',
    alternatives: card.forms.filter((form) => form.role === 'alternative').map((form) => form.text),
    note: card.note ?? '', example: card.example ?? '', status: card.status,
    partsOfSpeech: [...card.partsOfSpeech],
    tags: [...(card.tags ?? [])],
    imageData: card.assets.find((asset) => asset.kind === 'image')?.imageData ?? null,
  };
}

export function emptyDraft(sourceLanguage: string): CardDraft {
  return { sourceLanguage, sourceText: '', translations: [''], transcription: '', reading: '', alternatives: [], note: '', example: '', status: 'learning', partsOfSpeech: [], tags: [], imageData: null };
}

export function validateDraft(draft: CardDraft): boolean {
  return Boolean(draft.sourceText.trim() && draft.translations.some((value) => value.trim()))
    && draft.sourceText.length <= 2000
    && draft.translations.every((value) => value.length <= 2000)
    && draft.partsOfSpeech.every((value) => PARTS_OF_SPEECH.includes(value))
    && (!draft.imageData || (draft.imageData.length <= 2_800_000 && /^data:image\/(png|jpeg|webp);base64,/u.test(draft.imageData)));
}
