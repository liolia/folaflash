import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_PREFERENCES } from '../../src/domain/models';
import { libraryText as l } from '../../src/i18n/library';
import { practiceText as p } from '../../src/i18n/practice';
import { ru as t } from '../../src/i18n/ru';
import { emptyDraft } from '../../src/domain/card-draft';
import type { Card } from '../../src/domain/models';
import { RECENT_CARD_WINDOW_MS } from '../../src/domain/card-recency';

const api = vi.hoisted(() => ({ getLanguages: vi.fn(), getPreferences: vi.fn(), getSummary: vi.fn(), getCards: vi.fn(),
  deleteLanguage: vi.fn(), saveCards: vi.fn(), latest: vi.fn(), latestDrill: vi.fn() }));
vi.mock('../../src/data/repository', () => ({ repository: api, ConflictError: class extends Error {}, DuplicateLanguageError: class extends Error {} }));
vi.mock('../../src/data/practice-repository', () => ({ practiceRepository: { latest: api.latest } }));
vi.mock('../../src/features/drilling/repository', () => ({ drillRepository: { latest: api.latestDrill }, phraseRepository: { list: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../src/platform/network', () => ({ requireConnection: vi.fn().mockResolvedValue(undefined), OfflineError: class extends Error {} }));
vi.mock('../../src/platform/desktop', () => ({ isDesktop: true, isPracticeWindow: false, isDrillingWindow: false, getStorageDirectory: vi.fn().mockResolvedValue('/test'), openPracticeWindow: vi.fn(), closePracticeWindow: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn().mockResolvedValue(() => {}) }));
vi.mock('../../src/components/connection', () => ({ ConnectionBanner: () => null, useConnection: () => ({ status: 'online', refresh: vi.fn() }) }));

import { App } from '../../src/App';
import { BulkImport } from '../../src/components/BulkImport';
import { Library } from '../../src/components/Library';
import { CardEditor } from '../../src/components/CardEditor';

const languages = [{ code: 'en', name: 'Английский', direction: 'ltr' as const }, { code: 'zh', name: 'Китайский', direction: 'ltr' as const }];

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  api.getLanguages.mockResolvedValue(languages);
  api.getPreferences.mockResolvedValue(DEFAULT_PREFERENCES);
  api.getSummary.mockResolvedValue({ total: 4, learning: 4, known: 0 });
  api.latest.mockResolvedValue(null); api.deleteLanguage.mockResolvedValue(undefined);
  api.latestDrill.mockResolvedValue(null);
  api.getCards.mockResolvedValue([]); api.saveCards.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

test('recent highlighting respects sort, creation time and expiration while the library stays open', async () => {
  vi.useFakeTimers();
  const now = Date.parse('2026-11-07T12:00:00Z');
  vi.setSystemTime(now);
  const card = (id: string, created: number): Card => ({
    id, sourceLanguage: 'en', targetLanguage: 'ru', sourceText: id, translations: ['перевод'], transcription: null, note: null, example: null,
    status: 'learning', partsOfSpeech: [], forms: [], assets: [], createdAt: new Date(created).toISOString(), updatedAt: new Date(now).toISOString(), deletedAt: null, revision: 1,
  });
  api.getCards.mockResolvedValue([card('new', now), card('expiring', now - RECENT_CARD_WINDOW_MS + 1000), card('old-but-edited', now - RECENT_CARD_WINDOW_MS - 1000)]);
  await act(async () => { render(<Library language={languages[0]} languages={languages} online onChanged={vi.fn()} />); });
  const highlighted = () => screen.getAllByRole('listitem').filter((row) => row.classList.contains('recently-added'));
  expect(highlighted()).toHaveLength(2);
  expect(screen.getAllByText(l.recent)).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Изменить карточку: old-but-edited' })).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: l.sort }), { target: { value: 'source' } });
  expect(highlighted()).toHaveLength(0); expect(screen.queryByText(l.recent)).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: l.sort }), { target: { value: 'newest' } });
  await act(async () => { vi.advanceTimersByTime(1000); });
  expect(highlighted()).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Изменить карточку: expiring' })).toBeTruthy();
  vi.setSystemTime(now + RECENT_CARD_WINDOW_MS);
  fireEvent.focus(window);
  expect(highlighted()).toHaveLength(0);
});

test('empty practice opens the card editor directly, and cancelling does not reopen it', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: p.start }));
  fireEvent.click(await screen.findByRole('button', { name: p.addFirst }));
  expect(await screen.findByRole('dialog', { name: `${l.addCard} · Английский` })).toBeTruthy();
  expect(screen.queryByLabelText(l.image)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: l.cancel }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('heading', { name: l.libraryTitle })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: t.practice }));
  expect(screen.queryByRole('checkbox', { name: p.images })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: t.settings }));
  expect(screen.queryByText(t.showImages)).toBeNull();
});

test('editing with hidden image controls preserves an existing attachment on save', async () => {
  const initial = { ...emptyDraft('en'), id: 'existing', revision: 1, sourceText: 'apple', translations: ['яблоко'], imageData: 'data:image/jpeg;base64,saved' };
  render(<CardEditor initial={initial} language={languages[0]} online onSaved={vi.fn()} onClose={vi.fn()} />);
  expect(screen.queryByLabelText(l.image)).toBeNull();
  await act(async () => { fireEvent.submit(screen.getByRole('button', { name: l.save }).closest('form')!); });
  expect(api.saveCards).toHaveBeenCalledExactlyOnceWith([initial]);
});

test('library sorting works alongside search and status filters', async () => {
  const card = (id: string, sourceText: string, translation: string, status: 'learning' | 'known', date: string): Card => ({
    id, sourceLanguage: 'en', targetLanguage: 'ru', sourceText, translations: [translation], transcription: null, note: null, example: null,
    status, partsOfSpeech: [], forms: [], assets: [], createdAt: date, updatedAt: date, deletedAt: null, revision: 1,
  });
  api.getCards.mockResolvedValue([card('a', 'Apple', 'яблоко', 'learning', '2026-01-01'), card('b', 'book', 'книга', 'learning', '2026-01-03'), card('z', 'zebra', 'зебра', 'known', '2026-01-02')]);
  render(<Library language={languages[0]} languages={languages} online onChanged={vi.fn()} />);
  await screen.findByRole('button', { name: 'Изменить карточку: book' });
  const order = () => screen.getAllByRole('listitem').map((row) => row.querySelector('strong')?.textContent);
  expect(order()).toEqual(['book', 'zebra', 'Apple']);
  fireEvent.change(screen.getByRole('combobox', { name: l.sort }), { target: { value: 'source' } });
  expect(order()).toEqual(['Apple', 'book', 'zebra']);
  fireEvent.change(screen.getByRole('combobox', { name: l.sort }), { target: { value: 'translation' } });
  expect(order()).toEqual(['zebra', 'book', 'Apple']);
  fireEvent.click(screen.getByRole('button', { name: 'Изучаю 2' }));
  expect(order()).toEqual(['book', 'Apple']);
  fireEvent.change(screen.getByRole('searchbox', { name: l.search }), { target: { value: 'ябл' } });
  expect(order()).toEqual(['Apple']);
});

test('language deletion requires confirmation, includes card count and supports deleting the last language', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Удалить язык: Английский' }));
  expect(screen.getByText(/«Английский»: карточек — 4/u)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: l.cancel }));
  expect(api.deleteLanguage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Удалить язык: Английский' }));
  api.getLanguages.mockResolvedValue([languages[1]]);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: l.deleteLanguage })); });
  expect(api.deleteLanguage).toHaveBeenCalledExactlyOnceWith('en');
  fireEvent.click(await screen.findByRole('button', { name: 'Удалить язык: Китайский' }));
  api.getLanguages.mockResolvedValue([]);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: l.deleteLanguage })); });
  expect(screen.getByRole('heading', { name: l.noLanguages })).toBeTruthy();
  expect(screen.getByRole('button', { name: l.addLanguage })).toBeTruthy();
});

test('bulk import separates the screenshot fields in every language and blocks accidental wrong-language saving', async () => {
  const onSaved = vi.fn();
  render(<BulkImport language={languages[0]} languages={languages} cards={[]} online onSaved={onSaved} onClose={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox', { name: l.importLabel }), { target: { value: '日 rì\nчисло, день' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: l.parse })); });
  expect((screen.getByLabelText('Слово или выражение, карточка 1') as HTMLInputElement).value).toBe('日');
  expect((screen.getByLabelText('Чтение / альтернативная запись, карточка 1') as HTMLInputElement).value).toBe('rì');
  expect((screen.getByRole('button', { name: 'Добавить: 1' }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: l.importLanguage }), { target: { value: 'zh' } }); });
  expect((screen.getByRole('combobox', { name: l.importLanguage }) as HTMLSelectElement).value).toBe('zh');
  expect(screen.queryByRole('button', { name: l.parse })).toBeNull();
  expect((screen.getByLabelText('Пиньинь с тонами, карточка 1') as HTMLInputElement).value).toBe('rì');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Добавить: 1' })); });
  await waitFor(() => expect(onSaved).toHaveBeenCalledExactlyOnceWith(1));
  expect(api.saveCards.mock.calls[0][0][0]).toMatchObject({ sourceLanguage: 'zh', sourceText: '日', reading: 'rì', translations: ['число, день'] });
  expect(api.saveCards.mock.calls[0][1]).toBe(true);
});

test('switching import language preserves edits and choices while refreshing duplicate warnings', async () => {
  api.getCards.mockImplementation(async (code) => code === 'zh' ? [{ sourceText: '日' }] : []);
  render(<BulkImport language={languages[0]} languages={languages} cards={[]} online onSaved={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox', { name: l.importLabel }), { target: { value: '日 rì\nчисло, день\n茶 chá\nчай\n喝 hē\nпить' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: l.parse })); });
  fireEvent.change(screen.getByLabelText('Перевод на русский, карточка 1'), { target: { value: 'день' } });
  fireEvent.change(screen.getByLabelText('Чтение / альтернативная запись, карточка 1'), { target: { value: 'ri4' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Включить карточку 2' }));
  expect(screen.getByText('Будет добавлено карточек: 2')).toBeTruthy();
  await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: l.importLanguage }), { target: { value: 'zh' } }); });
  expect((screen.getByLabelText('Перевод на русский, карточка 1') as HTMLInputElement).value).toBe('день');
  expect((screen.getByLabelText('Пиньинь с тонами, карточка 1') as HTMLInputElement).value).toBe('ri4');
  expect((screen.getByRole('checkbox', { name: 'Включить карточку 1' }) as HTMLInputElement).checked).toBe(false);
  expect((screen.getByRole('checkbox', { name: 'Включить карточку 2' }) as HTMLInputElement).checked).toBe(false);
  expect(screen.getByText(l.duplicate)).toBeTruthy();
  expect(screen.getByText('Будет добавлено карточек: 1')).toBeTruthy();
  expect(screen.queryByText('1', { selector: '.import-include span' })).toBeNull();
  await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: l.importLanguage }), { target: { value: 'en' } }); });
  expect((screen.getByRole('checkbox', { name: 'Включить карточку 1' }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole('checkbox', { name: 'Включить карточку 2' }) as HTMLInputElement).checked).toBe(false);
  expect(screen.queryByText(l.duplicate)).toBeNull();
  expect(screen.getByText('Будет добавлено карточек: 2')).toBeTruthy();
});

test('a failed language switch retains the selected language and edited preview', async () => {
  render(<BulkImport language={languages[0]} languages={languages} cards={[]} online onSaved={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox', { name: l.importLabel }), { target: { value: '日 rì\nчисло, день' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: l.parse })); });
  fireEvent.change(screen.getByLabelText('Перевод на русский, карточка 1'), { target: { value: 'день' } });
  api.getCards.mockRejectedValueOnce(new Error('database unavailable'));
  await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: l.importLanguage }), { target: { value: 'zh' } }); });
  expect((screen.getByRole('combobox', { name: l.importLanguage }) as HTMLSelectElement).value).toBe('en');
  expect((screen.getByLabelText('Перевод на русский, карточка 1') as HTMLInputElement).value).toBe('день');
  expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
  expect((screen.getByRole('button', { name: 'Добавить: 1' }) as HTMLButtonElement).disabled).toBe(true);
});
