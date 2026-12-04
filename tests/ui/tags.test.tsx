import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { emptyDraft } from '../../src/domain/card-draft';
import { emptyPhrase } from '../../src/features/drilling/domain';
import { changeTags } from '../../src/domain/tags';
import type { Card } from '../../src/domain/models';
import type { Phrase } from '../../src/features/drilling/models';
import { libraryText as l } from '../../src/i18n/library';
import { tagText as t } from '../../src/i18n/tags';
import { d } from '../../src/features/drilling/text';
const api = vi.hoisted(() => ({ getCards: vi.fn(), getImageData: vi.fn(), saveCards: vi.fn(), updateCards: vi.fn(),
  list: vi.fn(), save: vi.fn(), updatePhrases: vi.fn(), start: vi.fn(), open: vi.fn() }));
vi.mock('../../src/data/repository', () => ({ repository: { getCards: api.getCards, getImageData: api.getImageData, saveCards: api.saveCards, updateTags: api.updateCards }, ConflictError: class extends Error {}, DuplicateLanguageError: class extends Error {} }));
vi.mock('../../src/features/drilling/repository', () => ({ phraseRepository: { list: api.list, save: api.save, updateTags: api.updatePhrases }, drillRepository: { start: api.start, open: api.open } }));
vi.mock('../../src/platform/network', () => ({ requireConnection: vi.fn().mockResolvedValue(undefined), OfflineError: class extends Error {} }));
import { Library } from '../../src/components/Library';
import { CardEditor } from '../../src/components/CardEditor';
import { BulkImport } from '../../src/components/BulkImport';
import { PhraseLibrary } from '../../src/features/drilling/PhraseLibrary';
import { PhraseImport } from '../../src/features/drilling/PhraseImport';
import { DrillLauncher } from '../../src/features/drilling/DrillLauncher';
import { TagDialog } from '../../src/components/Tags';
import { ConflictError } from '../../src/data/repository';
const language = { code:'en', name:'Английский', direction:'ltr' as const };
const card = (id: string, tags: string[]): Card => ({ ...emptyDraft('en'), id, targetLanguage:'ru', sourceText:id, translations:['перевод'], transcription:null, note:null, example:null,
  tags, forms:[], assets:[], createdAt:'2026-01-01', updatedAt:'2026-01-01', deletedAt:null, revision:1 });
const cards = [card('big',['Прилагательные','Размеры']), card('small',['прилагательные','Размеры']), card('red',['прилагательные','Цвета'])];
const phrase = (id: string, tags: string[]): Phrase => ({ ...emptyPhrase('en'), id, text:id, tags, createdAt:'1', updatedAt:'1', deletedAt:null, revision:1 });
const phrases = [phrase('I will be working.',['урок_3']), phrase('I work.',['урок_1'])];
beforeEach(() => {
  vi.clearAllMocks(); api.getCards.mockResolvedValue(cards); api.getImageData.mockResolvedValue(null); api.saveCards.mockResolvedValue(undefined); api.updateCards.mockResolvedValue(undefined);
  api.list.mockResolvedValue(phrases); api.save.mockResolvedValue(undefined); api.updatePhrases.mockResolvedValue(undefined);
  api.start.mockResolvedValue({ state:'active' }); api.open.mockResolvedValue(undefined);
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open',''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(cleanup);
test('word tags intersect, preserve selection hidden by filters, and batch edits keep other tags', async () => {
  let saved = [...cards]; api.getCards.mockImplementation(async () => saved);
  api.updateCards.mockImplementation(async (items: Card[], tags: string[]) => { saved = saved.map((item) => items.some((selected) => selected.id === item.id) ? { ...item, tags:changeTags(item.tags,tags,'add') } : item); });
  render(<Library language={language} languages={[language]} online onChanged={vi.fn()} />);
  await screen.findByRole('button',{name:`${l.editCard}: big`});
  fireEvent.click(screen.getByRole('button',{name:l.selectCards})); fireEvent.click(screen.getByRole('checkbox',{name:'Выбрать все найденные (3)'}));
  fireEvent.click(screen.getByText(t.filter)); fireEvent.click(screen.getByRole('checkbox',{name:'Размеры'})); fireEvent.click(screen.getByRole('checkbox',{name:'Прилагательные'}));
  expect(document.querySelectorAll('.word-list>li')).toHaveLength(2); expect(screen.getByText('Из них скрыто фильтрами: 1')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:t.edit}));
  expect(screen.getByRole('dialog').textContent).toContain('Выбрано записей: 3.');
  fireEvent.change(screen.getByRole('textbox',{name:t.field}),{target:{value:'урок_3\nphrasal-verbs'}});
  await act(async () => { fireEvent.click(screen.getByRole('button',{name:t.save})); });
  expect(api.updateCards).toHaveBeenCalledExactlyOnceWith(cards,['урок_3','phrasal-verbs'],'add');
  expect(saved[0].tags).toEqual(['Прилагательные','Размеры','урок_3','phrasal-verbs']);
  expect(screen.getByText(t.saved)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:t.clear})); expect(document.querySelectorAll('.word-list>li')).toHaveLength(3);
});
test('tag filtering works offline, while edits stay disabled', async () => {
  render(<Library language={language} languages={[language]} online={false} onChanged={vi.fn()} />);
  await screen.findByRole('button',{name:l.selectCards}); fireEvent.click(screen.getByText(t.filter)); fireEvent.click(screen.getByRole('checkbox',{name:'Размеры'}));
  expect(document.querySelectorAll('.word-list>li')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button',{name:l.selectCards})); fireEvent.click(screen.getByRole('checkbox',{name:'Выбрать все найденные (2)'}));
  expect((screen.getByRole('button',{name:t.edit}) as HTMLButtonElement).disabled).toBe(true); expect(api.updateCards).not.toHaveBeenCalled();
});
test('individual card form keeps tags including spaces and punctuation', async () => {
  render(<CardEditor initial={{ ...emptyDraft('en'), sourceText:'big', translations:['большой'] }} language={language} online onSaved={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox',{name:t.field}),{target:{value:'урок_3\nphrasal-verbs\nеда, напитки'}});
  await act(async () => { fireEvent.click(screen.getByRole('button',{name:l.save})); });
  expect(api.saveCards.mock.calls[0][0][0].tags).toEqual(['урок_3','phrasal-verbs','еда, напитки']);
});
test('word import applies shared tags to every included new card', async () => {
  render(<BulkImport language={language} languages={[language]} cards={[]} online onSaved={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox',{name:t.field}),{target:{value:'Lesson 3\nразмеры'}});
  fireEvent.change(screen.getByLabelText(l.importLabel),{target:{value:'huge - огромный\nsmall - маленький'}});
  await act(async () => { fireEvent.click(screen.getByRole('button',{name:l.parse})); });
  await act(async () => { fireEvent.click(screen.getByRole('button',{name:l.importSave.replace('{count}','2')})); });
  expect(api.saveCards.mock.calls[0][0].map((item: Card) => item.tags)).toEqual([['Lesson 3','размеры'],['Lesson 3','размеры']]);
});
test('phrase imports and selection share the same tag behavior', async () => {
  const view=render(<PhraseImport language={language} phrases={[]} online onSaved={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox',{name:t.field}),{target:{value:'урок_3\nFuture Continuous'}});
  fireEvent.change(screen.getByLabelText(d.batchInput),{target:{value:'One phrase.\nAnother phrase.'}});
  fireEvent.click(screen.getByRole('button',{name:d.preview}));
  await act(async () => { fireEvent.click(screen.getByRole('button',{name:d.saveBatch.replace('{count}','2')})); });
  expect(api.save.mock.calls[0][0].every((item: Phrase) => item.tags?.includes('Future Continuous'))).toBe(true);
  view.unmount();
  render(<PhraseLibrary language={language} online />);
  await screen.findByRole('button',{name:t.selectPhrases}); fireEvent.click(screen.getByRole('button',{name:t.selectPhrases}));
  fireEvent.click(screen.getByRole('checkbox',{name:'Выбрать все найденные (2)'})); fireEvent.click(screen.getByRole('button',{name:t.edit}));
  fireEvent.change(screen.getByRole('combobox',{name:t.operation}),{target:{value:'remove'}});
  fireEvent.change(screen.getByRole('textbox',{name:t.field}),{target:{value:'урок_3'}});
  await act(async () => { fireEvent.click(screen.getByRole('button',{name:t.save})); });
  expect(api.updatePhrases).toHaveBeenCalledExactlyOnceWith(phrases,['урок_3'],'remove');
});
test('drilling launches only phrases matching the chosen tags', async () => {
  render(<DrillLauncher language={language} session={null} online wordActive={false} onStarted={vi.fn()} onAdd={vi.fn()} onWords={vi.fn()} onBusyChange={vi.fn()} />);
  await waitFor(() => expect((screen.getByRole('button',{name:d.start}) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByText(t.filter)); fireEvent.click(screen.getByRole('checkbox',{name:'урок_3'}));
  await act(async () => { fireEvent.click(screen.getByRole('button',{name:d.start})); });
  expect(api.start).toHaveBeenCalledExactlyOnceWith('en',['I will be working.'],'single');
});
test('a tag conflict requires reopening the selection, and cancellation never writes', async () => {
  const save=vi.fn().mockRejectedValue(new ConflictError()); const close=vi.fn();
  render(<TagDialog count={2} hidden={0} online onSave={save} onClose={close} />);
  fireEvent.change(screen.getByRole('textbox',{name:t.field}),{target:{value:'new'}});
  await act(async () => { fireEvent.click(screen.getByRole('button',{name:t.save})); });
  expect(screen.getByRole('alert').textContent).toContain(t.conflict);
  expect((screen.getByRole('button',{name:t.save}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:t.back})); expect(close).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledTimes(1);
});
