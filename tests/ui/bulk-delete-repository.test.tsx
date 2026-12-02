import { beforeEach, expect, test, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { Card } from '../../src/domain/models';

const api = vi.hoisted(() => ({ invoke: vi.fn(), connection: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: api.invoke }));
vi.mock('../../src/platform/network', () => ({ requireConnection: api.connection }));
vi.mock('../../src/data/database', () => ({ getDatabase: vi.fn() }));
import { ConflictError, repository } from '../../src/data/repository';

const card = (id: string): Card => ({ id, sourceLanguage: 'zh', targetLanguage: 'ru', sourceText: id, translations: ['перевод'], transcription: null, note: null, example: null,
  status: 'learning', partsOfSpeech: [], forms: [], assets: [], createdAt: '1', updatedAt: '1', deletedAt: null, revision: 1 });
beforeEach(() => { vi.clearAllMocks(); api.invoke.mockResolvedValue(undefined); api.connection.mockResolvedValue(undefined); });
function executeCaptured(mode: string) {
  const statements = api.invoke.mock.calls[0][1].statements;
  const output = spawnSync('python3', [resolve('tests/fixtures/bulk-delete-check.py'), mode], { input: JSON.stringify(statements), encoding: 'utf8' });
  if (output.status !== 0) throw new Error(output.stderr);
  return JSON.parse(output.stdout);
}
test('bulk removal uses one transaction, preserves other words and history, and clears only selected attachments', async () => {
  await repository.deleteCards([card('a'), card('b'), card('a')]);
  expect(api.invoke).toHaveBeenCalledTimes(1);
  expect(api.invoke.mock.calls[0][0]).toBe('execute_transaction');
  const result = executeCaptured('success');
  expect(result.error).toBeNull(); expect(result.live).toEqual(['c', 'd']);
  for (const values of Object.values(result.children)) expect(values).toEqual(['c', 'd']);
  expect(result.images).toEqual({ a: null, b: null, c: 'saved-image', d: 'saved-image' });
  expect(result.revisions).toEqual({ a: 2, b: 2, c: 1, d: 1 }); expect(result.answers).toBe(2);
});
test('one changed card rolls back the whole group, including child records', async () => {
  await repository.deleteCards([card('a'), card('b')]);
  for (const mode of ['stale', 'wrong-language']) {
    const result = executeCaptured(mode);
    expect(result.error).toContain('This card has changed');
    expect(result.live).toEqual(['a', 'b', 'c', 'd']);
    for (const values of Object.values(result.children)) expect(values).toEqual(['a', 'b', 'c', 'd']);
    expect(result.revisions.a).toBe(1); expect(result.images.a).toBe('saved-image'); expect(result.answers).toBe(2);
  }
});
test('single-card deletion retains the same safeguards and leaves the rest untouched', async () => {
  await repository.deleteCard(card('a'));
  const result = executeCaptured('success');
  expect(result.error).toBeNull(); expect(result.live).toEqual(['b', 'c', 'd']);
  expect(result.children.word_forms).toEqual(['b', 'c', 'd']);
  expect(result.images.a).toBeNull(); expect(result.images.b).toBe('saved-image'); expect(result.answers).toBe(2);
});
test('empty selection and offline removal do not write, and conflicts stay recognizable', async () => {
  await expect(repository.deleteCards([])).rejects.toThrow();
  expect(api.invoke).not.toHaveBeenCalled();
  api.connection.mockRejectedValueOnce(new Error('offline'));
  await expect(repository.deleteCards([card('a')])).rejects.toThrow('offline');
  expect(api.invoke).not.toHaveBeenCalled();
  api.invoke.mockRejectedValueOnce('This card has changed. Reopen it before saving.');
  await expect(repository.deleteCards([card('a')])).rejects.toBeInstanceOf(ConflictError);
});
