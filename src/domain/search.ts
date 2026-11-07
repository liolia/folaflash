/** Search is forgiving; this key must never be used to grade answers or merge cards. */
export function searchKey(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/gu, 'е')
    .normalize('NFD')
    .replace(/[\u0300\u0301\u0304\u030c]/gu, '')
    .replace(/([\p{Script=Latin}\p{Mark}])[0-5]/gu, '$1')
    .normalize('NFC').trim().replace(/\s+/gu, ' ');
}
