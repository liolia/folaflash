import { invoke } from '@tauri-apps/api/core';

export class OfflineError extends Error {}

export async function checkConnection(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try { return await invoke<boolean>('check_connection'); }
  catch { return false; }
}

export async function requireConnection(): Promise<void> {
  if (!await checkConnection()) throw new OfflineError('offline');
}
