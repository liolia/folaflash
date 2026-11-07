// Stable identifiers are stored in the database; labels belong to localization.
export const PARTS_OF_SPEECH = [
  'noun', 'verb', 'adjective', 'adverb', 'pronoun', 'numeral',
  'preposition', 'postposition', 'conjunction', 'particle',
  'interjection', 'article', 'classifier', 'other',
] as const;

export type PartOfSpeech = typeof PARTS_OF_SPEECH[number];
