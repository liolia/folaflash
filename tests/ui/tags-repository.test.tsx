import { beforeEach, expect, test, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { emptyDraft } from '../../src/domain/card-draft';
import { emptyPhrase } from '../../src/features/drilling/domain';
import type { Card } from '../../src/domain/models';
import type { Phrase } from '../../src/features/drilling/models';
const api = vi.hoisted(() => ({ invoke: vi.fn(), select: vi.fn(), connection: vi.fn(), emit: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: api.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ emit: api.emit }));
vi.mock('../../src/platform/network', () => ({ requireConnection: api.connection }));
vi.mock('../../src/data/database', () => ({ getDatabase: async () => ({ select: api.select }) }));
import { ConflictError, repository } from '../../src/data/repository';
import { phraseRepository } from '../../src/features/drilling/repository';
const card = (id: string, tags: string[]): Card => ({ ...emptyDraft('zh'), id, targetLanguage: 'ru', sourceText: id, transcription: null, note: null, example: null, tags,
  forms: [], assets: [], createdAt: 'old-time', updatedAt: 'old-time', deletedAt: null, revision: 1 });
const phrase = (id: string, tags: string[]): Phrase => ({ ...emptyPhrase('en'), id, text: id, tags, createdAt: 'old-time', updatedAt: 'old-time', deletedAt: null, revision: 1 });
const execute = (options: Record<string, unknown> = {}) => {
  const statements = api.invoke.mock.calls[0]?.[1].statements ?? [];
  const output = spawnSync('python3', [resolve('tests/fixtures/tag-storage-check.py')], { input: JSON.stringify({ statements, ...options }), encoding: 'utf8' });
  if (output.status !== 0) throw new Error(output.stderr);
  return JSON.parse(output.stdout);
};
beforeEach(() => { vi.clearAllMocks(); api.invoke.mockResolvedValue(undefined); api.connection.mockResolvedValue(undefined); api.select.mockResolvedValue([]); api.emit.mockResolvedValue(undefined); });
test('batch card tags preserve other tags, content, creation time, readings and answer history', async () => {
  await repository.updateTags([card('a', ['old']), card('b', ['keep'])], ['Урок_3', 'урок_3'], 'add');
  const result = execute(); expect(result.error).toBeNull();
  expect(result.cards.map((row: Card) => row.tags)).toEqual([['old', 'Урок_3'], ['keep', 'Урок_3'], ['outside']]);
  expect(result.cards.map((row: { created: string }) => row.created)).toEqual(['old-time','old-time','old-time']);
  expect(result.answers).toBe(1); expect(result.translations).toBe(3); expect(result.readings).toBe(3);
  expect(result.phrases.every((row: { revision: number }) => row.revision === 1)).toBe(true);
});
test('one stale or moved record rolls back the full card/phrase tag selection', async () => {
  for (const kind of ['cards','phrases']) {
    api.invoke.mockClear();
    if (kind === 'cards') await repository.updateTags([card('a',['old']), card('b',['keep'])], ['new'], 'add');
    else await phraseRepository.updateTags([phrase('p',['old']), phrase('q',['keep'])], ['new'], 'add');
    for (const state of [{ stale: true }, { wrongLanguage: true }]) {
      const result = execute({ kind, ...state }); expect(result.error).toContain('This card has changed');
      expect(result[kind].map((row: { tags: string[] }) => row.tags)).toEqual([['old'],['keep'],['outside']]);
    }
  }
});
test('removing phrase tags keeps grammar/topic fields and other languages untouched', async () => {
  await phraseRepository.updateTags([phrase('p',['old']), phrase('q',['keep'])], ['OLD'], 'remove');
  const result = execute(); expect(result.error).toBeNull();
  expect(result.phrases.map((row: Phrase) => row.tags)).toEqual([[],['keep'],['outside']]);
  expect(result.phrases.every((row: { topic: string; grammar: string }) => row.topic === 'Topic' && row.grammar === 'Grammar')).toBe(true);
  expect(result.cards.every((row: { revision: number }) => row.revision === 1)).toBe(true);
});
test('new and edited cards retain normalized tags when reloaded through actual repository SELECTs', async () => {
  for (const edit of [false,true]) {
    api.invoke.mockClear(); api.select.mockResolvedValue([]);
    await repository.saveCards([{ ...emptyDraft('zh'), ...(edit ? { id:'a', revision:1 } : {}), sourceText:'tagged word', translations:['translation'], tags:[' размеры ', 'Размеры', 'phrasal-verbs'] }]);
    api.select.mockImplementation(async (query: string, values: unknown[] = []) => execute({ query, values }).rows);
    const saved = (await repository.getCards('zh')).find((item) => item.sourceText === 'tagged word');
    expect(saved?.tags).toEqual(['размеры','phrasal-verbs']); expect(saved?.translations).toEqual(['translation']);
  }
});
test('new and edited phrases retain free-form tags when reloaded', async () => {
  for (const edit of [false,true]) {
    api.invoke.mockClear();
    await phraseRepository.save([{ ...emptyPhrase('en'), ...(edit ? { id:'p', revision:1 } : {}), text:'Tagged phrase.', topic:'Topic', grammar:'Grammar', tags:['Lesson 3','lesson 3','еда, напитки'] }]);
    api.select.mockImplementation(async (query: string, values: unknown[] = []) => execute({ query, values }).rows);
    const saved = (await phraseRepository.list('en')).find((item) => item.text === 'Tagged phrase.');
    expect(saved?.tags).toEqual(['Lesson 3','еда, напитки']); expect(saved?.grammar).toBe('Grammar');
  }
});
test('offline writes, empty selections and mixed languages cannot modify tags', async () => {
  await expect(repository.updateTags([], ['x'], 'add')).rejects.toThrow();
  await expect(repository.updateTags([card('a',[]), { ...card('c',[]), sourceLanguage:'en' }], ['x'], 'add')).rejects.toThrow();
  expect(api.invoke).not.toHaveBeenCalled(); api.connection.mockRejectedValueOnce(new Error('offline'));
  await expect(repository.updateTags([card('a',[])], ['x'], 'add')).rejects.toThrow('offline');
  expect(api.invoke).not.toHaveBeenCalled(); api.invoke.mockRejectedValueOnce('This card has changed');
  await expect(repository.updateTags([card('a',[])], ['x'], 'add')).rejects.toBeInstanceOf(ConflictError);
});
