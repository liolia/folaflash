import { convertFileSrc } from '@tauri-apps/api/core';
import type { WorksheetFont } from './worksheet-model';

export const WORKSHEET_KAITI_FAMILY = 'MezhduDelomKaiTi';
let pending: Promise<void> | null = null;

/** Load the user's font once per webview; neither copy nor distribute the font file. */
export function ensureWorksheetFont(font: WorksheetFont): Promise<void> {
  if (font === 'system') return Promise.resolve();
  if (pending) return pending;
  pending = (async () => {
    if (typeof FontFace === 'undefined' || !document.fonts) throw new Error('Font loading is unavailable');
    const url = convertFileSrc('kaiti.ttf', 'worksheet-font');
    const face = new FontFace(WORKSHEET_KAITI_FAMILY, `url("${url}") format("truetype")`, { weight: '400', style: 'normal' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const loaded = await Promise.race([face.load(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Font loading timed out')), 15000); })]);
      document.fonts.add(loaded);
      await document.fonts.ready;
    } finally { clearTimeout(timer); }
  })().catch((error: unknown) => { pending = null; throw error; });
  return pending;
}
