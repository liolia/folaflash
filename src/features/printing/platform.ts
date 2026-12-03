import { invoke } from '@tauri-apps/api/core';

export async function printFlashcards(): Promise<void> {
  await invoke('print_flashcards');
}
