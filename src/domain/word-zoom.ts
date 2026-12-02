/** Inspect unfamiliar scripts by their actual text, including user-added languages. */
export function canEnlargeWord(text: string): boolean {
  return Array.from(text).some((character) => /\p{Letter}/u.test(character)
    && !/[\p{Script_Extensions=Latin}\p{Script_Extensions=Cyrillic}]/u.test(character));
}
