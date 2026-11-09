import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { emptyPhrase } from '../../src/features/drilling/domain';
import type { DrillSession, Phrase } from '../../src/features/drilling/models';
import { d } from '../../src/features/drilling/text';

const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn(), remove: vi.fn(), start: vi.fn(), open: vi.fn(), finish: vi.fn() }));
vi.mock('../../src/features/drilling/repository', () => ({ phraseRepository: api, drillRepository: api }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn().mockResolvedValue(() => {}) }));
vi.mock('../../src/platform/desktop', () => ({ setPracticePinned: vi.fn().mockResolvedValue(undefined) }));

import { PhraseImport } from '../../src/features/drilling/PhraseImport';
import { PhraseLibrary } from '../../src/features/drilling/PhraseLibrary';
import { DrillLauncher } from '../../src/features/drilling/DrillLauncher';
import { DrillWindow } from '../../src/features/drilling/DrillWindow';
const language = { code: 'en', name: 'Английский', direction: 'ltr' as const };
const phrase = (id: string, text: string, topic = '', grammar = ''): Phrase => ({ ...emptyPhrase('en'), id, text, topic, grammar,
  createdAt: '2026-11-09', updatedAt: '2026-11-09', deletedAt: null, revision: 1 });
const phrases = [phrase('a', 'She works here.', 'Work', 'Present Simple'), phrase('b', 'They work here.', 'Work', 'Present Simple'), phrase('c', 'Will you be travelling?', 'Travel', 'Future Continuous')];
const session: DrillSession = { id: 'session', language: 'en', languageName: 'Английский', writingDirection: 'ltr', display: 'single', phrases,
  state: 'active', createdAt: '2026-11-09', finishedAt: null };
beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  api.list.mockResolvedValue(phrases); api.save.mockResolvedValue(undefined); api.remove.mockResolvedValue(undefined);
  api.start.mockResolvedValue(session); api.open.mockResolvedValue(undefined); api.finish.mockResolvedValue(undefined);
});
afterEach(cleanup);

test('batch keeps full phrases, excludes duplicates and applies shared optional labels to selected rows', async () => {
  const onSaved = vi.fn();
  render(<PhraseImport language={language} phrases={phrases} online onSaved={onSaved} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText(new RegExp(`^${d.topic}`)), { target: { value: 'Daily life' } });
  fireEvent.change(screen.getByLabelText(new RegExp(`^${d.grammar}`)), { target: { value: 'Future Continuous · Unit 24' } });
  fireEvent.change(screen.getByLabelText(d.batchInput), { target: { value: 'She works here.\nI will be working, all day.\nI will be working, all day.\n你好吗？' } });
  fireEvent.click(screen.getByRole('button', { name: d.preview }));
  expect(screen.getByText('Будет добавлено фраз: 2')).toBeTruthy();
  expect((screen.getByLabelText('Включить фразу 1') as HTMLInputElement).checked).toBe(false);
  expect((screen.getByLabelText('Включить фразу 3') as HTMLInputElement).checked).toBe(false);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Добавить: 2' })); });
  expect(api.save.mock.calls[0][0]).toEqual([
    { ...emptyPhrase('en'), text: 'I will be working, all day.', topic: 'Daily life', grammar: 'Future Continuous · Unit 24' },
    { ...emptyPhrase('en'), text: '你好吗？', topic: 'Daily life', grammar: 'Future Continuous · Unit 24' },
  ]);
  expect(onSaved).toHaveBeenCalledExactlyOnceWith(2);
});
test('phrase library intersects topic and grammar, and confirms deletion of only the chosen phrase', async () => {
  render(<PhraseLibrary language={language} online />);
  await screen.findByRole('button', { name: 'Изменить фразу: She works here.' });
  fireEvent.change(screen.getByLabelText(d.topic), { target: { value: 'Work' } });
  fireEvent.change(screen.getByLabelText(d.grammar), { target: { value: 'Future Continuous' } });
  expect(screen.getByRole('heading', { name: d.noMatches })).toBeTruthy();
  fireEvent.change(screen.getByLabelText(d.grammar), { target: { value: 'Present Simple' } });
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Удалить: She works here.' }));
  expect(api.remove).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: d.remove })); });
  expect(api.remove).toHaveBeenCalledExactlyOnceWith(phrases[0]);
});
test('offline manual workout selects only matching saved phrases and opens the separate window', async () => {
  const onStarted = vi.fn();
  render(<DrillLauncher language={language} session={null} online={false} wordActive={false} onStarted={onStarted} onAdd={vi.fn()} onWords={vi.fn()} onBusyChange={vi.fn()} />);
  await waitFor(() => expect((screen.getByRole('button', { name: d.start }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.change(screen.getByLabelText(d.grammar), { target: { value: 'Future Continuous' } });
  fireEvent.change(screen.getByLabelText(d.size), { target: { value: '10' } });
  fireEvent.change(screen.getByLabelText(d.display), { target: { value: 'all' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: d.start })); });
  expect(api.start).toHaveBeenCalledExactlyOnceWith('en', ['c'], 'all');
  expect(api.open).toHaveBeenCalledTimes(1); expect(onStarted).toHaveBeenCalledExactlyOnceWith(session);
});
test('an empty workout explains adding phrases instead of silently doing nothing', async () => {
  api.list.mockResolvedValue([]); const onAdd = vi.fn();
  render(<DrillLauncher language={language} session={null} online wordActive={false} onStarted={vi.fn()} onAdd={onAdd} onWords={vi.fn()} onBusyChange={vi.fn()} />);
  await waitFor(() => expect((screen.getByRole('button', { name: d.start }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: d.start }));
  expect(await screen.findByRole('dialog', { name: d.empty })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: d.add }));
  expect(onAdd).toHaveBeenCalledTimes(1); expect(api.start).not.toHaveBeenCalled();
});
test('the speaking window supports repetition and full-set view, then finishes the exact session without grading', async () => {
  render(<DrillWindow session={session} />);
  expect(screen.getByRole('heading', { name: 'She works here.' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: d.next }));
  expect(screen.getByRole('heading', { name: 'They work here.' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: d.next }));
  fireEvent.click(screen.getByRole('button', { name: d.repeat }));
  expect(screen.getByRole('heading', { name: 'She works here.' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: d.all }));
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(api.finish).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: d.finish })); });
  expect(api.finish).toHaveBeenCalledExactlyOnceWith(true, 'session');
});
test('a failed interruption leaves the current phrases visible and can be retried', async () => {
  api.finish.mockRejectedValueOnce(new Error('disk unavailable'));
  render(<DrillWindow session={session} />);
  await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: d.interrupt }).find((button) => button.closest('footer'))!); });
  expect(screen.getByRole('alert').textContent).toContain(d.saveError);
  expect(screen.getByRole('heading', { name: 'She works here.' })).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: d.finish })); });
  expect(api.finish).toHaveBeenLastCalledWith(true, 'session');
});

test('the next shorter workout resets position safely in the already open mini window', () => {
  const view = render(<DrillWindow session={session} />);
  fireEvent.click(screen.getByRole('button', { name: d.next }));
  fireEvent.click(screen.getByRole('button', { name: d.next }));
  view.rerender(<DrillWindow session={{ ...session, id: 'next-session', phrases: [phrases[0]] }} />);
  expect(screen.getByRole('heading', { name: 'She works here.' })).toBeTruthy();
  expect(screen.getByText('Фраза 1 из 1')).toBeTruthy();
});
