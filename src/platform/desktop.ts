import { invoke, isTauri } from '@tauri-apps/api/core';
import { emitTo } from '@tauri-apps/api/event';
import { appConfigDir } from '@tauri-apps/api/path';
import { getCurrentWindow } from '@tauri-apps/api/window';

export const isDesktop = isTauri();
export const isPracticeWindow = isDesktop && getCurrentWindow().label === 'practice';
export const isDrillingWindow = isDesktop && getCurrentWindow().label === 'drilling';

export async function openPracticeWindow(): Promise<void> {
  // The compact window already exists, so reload its language before showing it.
  await emitTo('practice', 'preferences-changed');
  await invoke('open_practice');
}

export async function closePracticeWindow(): Promise<void> {
  await invoke('close_practice');
}

export async function setPracticePinned(pinned: boolean): Promise<void> {
  await getCurrentWindow().setAlwaysOnTop(pinned);
}

export async function getStorageDirectory(): Promise<string> {
  return appConfigDir();
}
