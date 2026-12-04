import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_PREFERENCES } from '../../src/domain/models';
import { libraryText as l } from '../../src/i18n/library';
import { practiceText as p } from '../../src/i18n/practice';
import { ru as t } from '../../src/i18n/ru';
import { emptyDraft } from '../../src/domain/card-draft';
import type { Card } from '../../src/domain/models';
import { RECENT_CARD_WINDOW_MS } from '../../src/domain/card-recency';
import { ConflictError } from '../../src/data/repository';

const api = vi.hoisted(() => ({ getLanguages: vi.fn(), getPreferences: vi.fn(), getSummary: vi.fn(), getCards: vi.fn(),
  addLanguage: vi.fn(), deleteLanguage: vi.fn(), saveCards: vi.fn(), latest: vi.fn(), latestDrill: vi.fn(), getImageData: vi.fn(), deleteCards: vi.fn(), connectionStatus: 'online' }));
vi.mock('../../src/data/repository', () => ({ repository: api, ConflictError: class extends Error {}, DuplicateLanguageError: class extends Error {} }));
vi.mock('../../src/data/practice-repository', () => ({ practiceRepository: { latest: api.latest } }));
vi.mock('../../src/features/drilling/repository', () => ({ drillRepository: { latest: api.latestDrill }, phraseRepository: { list: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../src/platform/network', () => ({ requireConnection: vi.fn().mockResolvedValue(undefined), OfflineError: class extends Error {} }));
vi.mock('../../src/platform/desktop', () => ({ isDesktop: true, isPracticeWindow: false, isDrillingWindow: false, getStorageDirectory: vi.fn().mockResolvedValue('/test'), openPracticeWindow: vi.fn(), closePracticeWindow: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn().mockResolvedValue(() => {}) }));
vi.mock('../../src/components/connection', () => ({ ConnectionBanner: () => null, useConnection: () => ({ status: api.connectionStatus, refresh: vi.fn() }) }));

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
  api.addLanguage.mockReset(); api.connectionStatus = 'online';
  api.getPreferences.mockResolvedValue(DEFAULT_PREFERENCES);
  api.getSummary.mockResolvedValue({ total: 4, learning: 4, known: 0 });
  api.latest.mockResolvedValue(null); api.deleteLanguage.mockResolvedValue(undefined);
  api.latestDrill.mockResolvedValue(null);
  api.getCards.mockResolvedValue([]); api.saveCards.mockResolvedValue(undefined);
  api.getImageData.mockResolvedValue(null);
  api.deleteCards.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

test('a new installation asks for a language and opens only the selected Arabic library', async () => {
  const arabic = { code: 'ar', name: 'Арабский', direction: 'rtl' as const };
  api.getLanguages.mockResolvedValue([]);
  api.getSummary.mockResolvedValue({ total: 0, learning: 0, known: 0 });
  api.addLanguage.mockImplementation(async () => {
    api.getLanguages.mockResolvedValue([arabic]);
    api.getPreferences.mockResolvedValue({ ...DEFAULT_PREFERENCES, activeLanguage: 'ar' });
  });
  render(<App />);
  expect(await screen.findByRole('heading', { name: l.noLanguages })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Начать сессию' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: l.addLanguage }));
  const choice = screen.getByRole('combobox', { name: l.languageChoice }) as HTMLSelectElement;
  expect(choice.value).toBe('');
  for (const name of ['Английский', 'Китайский', 'Иврит']) expect(screen.getByRole('option', { name })).toBeTruthy();
  expect(screen.getByRole('button', { name: l.add }).hasAttribute('disabled')).toBe(true);
  fireEvent.change(choice, { target: { value: 'ar' } });
  expect((screen.getByRole('combobox', { name: l.writingDirection }) as HTMLSelectElement).value).toBe('rtl');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: l.add })); });
  expect(api.addLanguage).toHaveBeenCalledExactlyOnceWith(arabic);
  expect(await screen.findByRole('button', { name: 'Удалить язык: Арабский' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Удалить язык: Английский' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Удалить язык: Китайский' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Лексика' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Говорение' })).toBeTruthy();
});

test('first-language selection can be cancelled, retried after failure, or set to a custom RTL language', async () => {
  api.getLanguages.mockResolvedValue([]);
  api.addLanguage.mockRejectedValue(new Error('database unavailable'));
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: l.addLanguage }));
  fireEvent.change(screen.getByRole('combobox', { name: l.languageChoice }), { target: { value: 'zh' } });
  fireEvent.click(screen.getByRole('button', { name: l.cancel }));
  expect(api.addLanguage).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: l.noLanguages })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: l.addLanguage }));
  fireEvent.change(screen.getByRole('combobox', { name: l.languageChoice }), { target: { value: 'custom' } });
  fireEvent.change(screen.getByRole('textbox', { name: l.languageName }), { target: { value: 'Мой язык' } });
  fireEvent.change(screen.getByRole('combobox', { name: l.writingDirection }), { target: { value: 'rtl' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: l.add })); });
  expect(screen.getByRole('alert').textContent).toBe(l.saveError);
  expect((screen.getByRole('textbox', { name: l.languageName }) as HTMLInputElement).value).toBe('Мой язык');
  api.addLanguage.mockResolvedValue(undefined);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: l.add })); });
  expect(api.addLanguage).toHaveBeenLastCalledWith({ code: expect.stringMatching(/^custom-/u), name: 'Мой язык', direction: 'rtl' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('first-language setup respects the offline restriction without silently creating defaults', async () => {
  api.getLanguages.mockResolvedValue([]); api.connectionStatus = 'offline';
  render(<App />);
  expect(await screen.findByRole('heading', { name: l.noLanguages })).toBeTruthy();
  expect(screen.getByRole('button', { name: l.addLanguage }).hasAttribute('disabled')).toBe(true);
  expect(api.addLanguage).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

const zoomCard: Card = { id: 'tea', sourceLanguage: 'zh', targetLanguage: 'ru', sourceText: '茶', translations: ['чай'], transcription: null, note: null, example: null,
  status: 'learning', partsOfSpeech: [], forms: [], assets: [], createdAt: '2026-01-01', updatedAt: '2026-01-01', deletedAt: null, revision: 1 };

const selectionCards: Card[] = [zoomCard, { ...zoomCard, id: 'rice', sourceText: '米饭', translations: ['рис'] }, { ...zoomCard, id: 'water', sourceText: '水', translations: ['вода'], status: 'known' }];

test('selection survives search and sort, selects only found cards, and cancel preserves choices', async () => {
  api.getCards.mockResolvedValue(selectionCards);
  render(<Library language={languages[1]} languages={languages} online onChanged={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: l.selectCards }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать карточку: 茶' }));
  const all = screen.getByRole('checkbox', { name: 'Выбрать все найденные (3)' }) as HTMLInputElement;
  expect(all.indeterminate).toBe(true);
  fireEvent.change(screen.getByRole('searchbox', { name: l.search }), { target: { value: 'рис' } });
  expect(screen.getByText('Из них скрыто фильтрами: 1')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать все найденные (1)' }));
  expect(screen.getByText('Выбрано карточек: 2')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать все найденные (1)' }));
  expect(screen.getByText('Выбрано карточек: 1')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать все найденные (1)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить выбранные (2)' }));
  expect(screen.getByText(/Будет удалено карточек: 2/u)).toBeTruthy();
  expect(api.deleteCards).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: l.cancel }));
  fireEvent.change(screen.getByRole('searchbox', { name: l.search }), { target: { value: '' } });
  fireEvent.change(screen.getByRole('combobox', { name: l.sort }), { target: { value: 'translation' } });
  expect((screen.getByRole('checkbox', { name: 'Выбрать карточку: 茶' }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole('checkbox', { name: 'Выбрать карточку: 米饭' }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole('checkbox', { name: 'Выбрать карточку: 水' }) as HTMLInputElement).checked).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: l.clearSelection }));
  expect(screen.getByText('Выбрано карточек: 0')).toBeTruthy();
});

test('bulk deletion requires confirmation, keeps unrelated cards and refreshes the library', async () => {
  let remaining = [...selectionCards]; const onChanged = vi.fn().mockResolvedValue(undefined);
  api.getCards.mockImplementation(async () => remaining);
  api.deleteCards.mockImplementation(async (selected: Card[]) => { remaining = remaining.filter((card) => !selected.some((item) => item.id === card.id)); });
  render(<Library language={languages[1]} languages={languages} online onChanged={onChanged} />);
  await screen.findByRole('button', { name: `${l.editCard}: 茶` });
  fireEvent.click(screen.getByRole('button', { name: l.selectCards }));
  fireEvent.click(screen.getByRole('button', { name: 'Выбрать карточку: 茶' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать карточку: 米饭' }));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить выбранные (2)' }));
  expect(api.deleteCards).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Удалить 2' })); });
  expect(api.deleteCards).toHaveBeenCalledExactlyOnceWith([selectionCards[0], selectionCards[1]]);
  expect(onChanged).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Удалено карточек: 2.')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: `${l.editCard}: 水` })).toBeTruthy();
  expect(screen.queryByRole('button', { name: `${l.editCard}: 茶` })).toBeNull();
});

test('offline selection, zoom and print settings work, and a language switch resets selection', async () => {
  api.getCards.mockImplementation(async (language: string) => language === 'zh' ? selectionCards : [{ ...zoomCard, sourceLanguage: 'en', sourceText: 'tea' }]);
  const view = render(<Library language={languages[1]} languages={languages} online={false} onChanged={vi.fn()} />);
  await screen.findByRole('button', { name: `${l.enlargeWord}: 茶` });
  fireEvent.click(screen.getByRole('button', { name: l.selectCards }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать карточку: 茶' }));
  expect((screen.getByRole('button', { name: 'Удалить выбранные (1)' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: l.printWorksheets }) as HTMLButtonElement).disabled).toBe(false);
  expect((screen.getByRole('button', { name: l.printCards }) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: l.printCards }));
  expect(screen.getByRole('dialog', { name: 'Карточки для печати' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Вернуться к выбору слов' }));
  fireEvent.click(screen.getByRole('button', { name: l.printWorksheets }));
  expect(screen.getByRole('dialog', { name: 'Прописи' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Вернуться к выбору слов' }));
  fireEvent.click(screen.getByRole('button', { name: `${l.enlargeWord}: 茶` }));
  fireEvent.click(screen.getByRole('button', { name: l.close }));
  expect(screen.getByText('Выбрано карточек: 1')).toBeTruthy();
  view.rerender(<Library key="en" language={languages[0]} languages={languages} online onChanged={vi.fn()} />);
  await screen.findByRole('button', { name: `${l.editCard}: tea` });
  fireEvent.click(screen.getByRole('button', { name: l.selectCards }));
  expect(screen.getByText('Выбрано карточек: 0')).toBeTruthy();
  expect(screen.queryByRole('button', { name: l.printWorksheets })).toBeNull();
  expect(api.deleteCards).not.toHaveBeenCalled();
});

test('a failed delete keeps the selection and allows retrying without selecting everything again', async () => {
  api.getCards.mockResolvedValue(selectionCards);
  api.deleteCards.mockRejectedValueOnce(new Error('disk error'));
  render(<Library language={languages[1]} languages={languages} online onChanged={vi.fn()} />);
  await screen.findByRole('button', { name: `${l.editCard}: 茶` });
  fireEvent.click(screen.getByRole('button', { name: l.selectCards }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать карточку: 茶' }));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить выбранные (1)' }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Удалить 1' })); });
  expect(screen.getByRole('alert').textContent).toContain(l.saveError);
  expect(screen.getByRole('dialog', { name: l.deleteSelectedTitle })).toBeTruthy();
  expect(api.deleteCards).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: l.cancel }));
  expect((screen.getByRole('checkbox', { name: 'Выбрать карточку: 茶' }) as HTMLInputElement).checked).toBe(true);
  api.getCards.mockResolvedValue(selectionCards.slice(1));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить выбранные (1)' }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Удалить 1' })); });
  expect(api.deleteCards).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Удалено карточек: 1.')).toBeTruthy();
});

test('a revision conflict reloads cards and requires confirming the updated selection again', async () => {
  api.getCards.mockResolvedValue(selectionCards);
  api.deleteCards.mockRejectedValueOnce(new ConflictError('conflict'));
  render(<Library language={languages[1]} languages={languages} online onChanged={vi.fn()} />);
  await screen.findByRole('button', { name: `${l.editCard}: 茶` });
  fireEvent.click(screen.getByRole('button', { name: l.selectCards }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать карточку: 茶' }));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить выбранные (1)' }));
  const updated = { ...selectionCards[0], revision: 2, translations: ['новый перевод'] };
  api.getCards.mockResolvedValue([updated, ...selectionCards.slice(1)]);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Удалить 1' })); });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain(l.selectionChanged);
  expect(screen.getByText('новый перевод')).toBeTruthy();
  expect(api.deleteCards).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Удалить выбранные (1)' }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Удалить 1' })); });
  expect(api.deleteCards).toHaveBeenLastCalledWith([updated]);
});

test('zoom is click-only, works offline and closes without opening the card editor', async () => {
  api.getCards.mockResolvedValue([zoomCard]);
  render(<Library language={languages[1]} languages={languages} online={false} onChanged={vi.fn()} />);
  const enlarge = await screen.findByRole('button', { name: `${l.enlargeWord}: 茶` });
  fireEvent.mouseEnter(enlarge);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect((screen.getByRole('button', { name: `${l.editCard}: 茶` }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(enlarge);
  const dialog = screen.getByRole('dialog', { name: l.enlargedWord });
  expect(dialog.querySelector('.enlarged-word-text')?.textContent).toBe('茶');
  expect(api.getImageData).not.toHaveBeenCalled();
  fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(api.getImageData).not.toHaveBeenCalled();
});

test('the card area still edits, while zoom supports close button, backdrop and preserves Arabic direction', async () => {
  const language = { code: 'ar', name: 'Арабский', direction: 'rtl' as const };
  api.getCards.mockResolvedValue([{ ...zoomCard, sourceLanguage: 'ar', sourceText: 'العربية' }]);
  render(<Library language={language} languages={[language]} online onChanged={vi.fn()} />);
  const enlarge = await screen.findByRole('button', { name: `${l.enlargeWord}: العربية` });
  fireEvent.click(enlarge);
  let dialog = screen.getByRole('dialog', { name: l.enlargedWord });
  expect(dialog.querySelector('.enlarged-word-text')?.getAttribute('dir')).toBe('rtl');
  fireEvent.click(screen.getByRole('button', { name: l.close }));
  fireEvent.click(enlarge);
  dialog = screen.getByRole('dialog', { name: l.enlargedWord });
  fireEvent.click(dialog.querySelector('.enlarged-word-text')!);
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.pointerDown(dialog, { clientX: -10, clientY: -10 });
  fireEvent.click(dialog, { clientX: -10, clientY: -10 });
  expect(screen.queryByRole('dialog')).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: `${l.editCard}: العربية` })); });
  expect(api.getImageData).toHaveBeenCalledExactlyOnceWith('tea');
  expect(screen.getByRole('dialog', { name: `${l.editCard} · Арабский` })).toBeTruthy();
});

test('Latin-only cards retain the original edit action without a zoom trigger', async () => {
  api.getCards.mockResolvedValue([{ ...zoomCard, sourceLanguage: 'en', sourceText: 'huge' }]);
  render(<Library language={languages[0]} languages={languages} online onChanged={vi.fn()} />);
  const edit = await screen.findByRole('button', { name: `${l.editCard}: huge` });
  expect(screen.queryByRole('button', { name: `${l.enlargeWord}: huge` })).toBeNull();
  await act(async () => { fireEvent.click(edit); });
  expect(screen.getByRole('dialog', { name: `${l.editCard} · Английский` })).toBeTruthy();
});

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
