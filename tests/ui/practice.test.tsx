import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Card, PracticeItem, SessionView } from '../../src/domain/models';
import { DEFAULT_PREFERENCES } from '../../src/domain/models';
import { practiceText as p } from '../../src/i18n/practice';

const api = vi.hoisted(() => ({ answer: vi.fn(), start: vi.fn(), history: vi.fn(), getCards: vi.fn(), getImageData: vi.fn(), setPreference: vi.fn(), close: vi.fn(), open: vi.fn(), pin: vi.fn() }));
vi.mock('../../src/data/practice-repository', () => ({ practiceRepository: { answer: api.answer, start: api.start, history: api.history } }));
vi.mock('../../src/data/repository', () => ({
  repository: { getCards: api.getCards, getImageData: api.getImageData, setPreference: api.setPreference },
  ConflictError: class extends Error {}, DuplicateLanguageError: class extends Error {},
}));
vi.mock('../../src/platform/desktop', () => ({ closePracticeWindow: api.close, openPracticeWindow: api.open, setPracticePinned: api.pin }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }));

import { PracticeWindow } from '../../src/components/PracticeWindow';
import { PracticeLauncher } from '../../src/components/PracticeLauncher';

const first: PracticeItem = { cardId: 'first', prompt: 'учиться', sourceText: '学习', reading: 'xuéxí', translations: ['учиться'], acceptedAnswers: [{ text: '学习', kind: 'text' }, { text: 'xuéxí', kind: 'pinyin' }], hasImage: false };
const second: PracticeItem = { cardId: 'second', prompt: 'пить', sourceText: '喝', reading: 'hē', translations: ['пить'], acceptedAnswers: [{ text: '喝', kind: 'text' }, { text: 'hē', kind: 'pinyin' }], hasImage: false };

function session(items = [first, second]): SessionView {
  return { id: 'session', options: { language: 'zh', languageName: 'Китайский', writingDirection: 'ltr', direction: 'to-foreign', size: 20, showImages: false, chinesePrompt: 'both' },
    items, plannedCount: items.length, answeredCount: 0, correct: 0, skipped: 0, state: 'active', createdAt: '2026-11-06T12:00:00Z', finishedAt: null };
}

function Harness({ initial }: { initial: SessionView }) {
  const [value, setValue] = useState(initial);
  return <PracticeWindow session={value} onSession={setValue} />;
}

function word(id: string): Card {
  return { id, sourceLanguage: 'en', targetLanguage: 'ru', sourceText: id, translations: ['перевод'], transcription: null, note: null, example: null, status: 'learning', partsOfSpeech: [], forms: [], assets: [], createdAt: '2026-01-01', updatedAt: '2026-01-01', deletedAt: null, revision: 1 };
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  api.answer.mockReset(); api.start.mockReset(); api.getCards.mockReset(); api.history.mockReset(); api.getImageData.mockReset();
  api.close.mockResolvedValue(undefined); api.open.mockResolvedValue(undefined); api.pin.mockResolvedValue(undefined); api.setPreference.mockResolvedValue(undefined);
  api.history.mockResolvedValue({ sessions: [], answers: [] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('practice window', () => {
  test('wrong attempts are unlimited; only the final correct answer is recorded', async () => {
    vi.useFakeTimers();
    const initial = session([first]);
    api.answer.mockResolvedValue({ ...initial, answeredCount: 1, correct: 1, state: 'completed' });
    render(<Harness initial={initial} />);
    const input = screen.getByRole('textbox', { name: p.answer });
    for (const value of ['xuexi', 'xue3xi2']) {
      fireEvent.change(input, { target: { value } }); fireEvent.click(screen.getByRole('button', { name: p.check }));
      expect(screen.getByText(p.mismatch)).toBeTruthy();
      expect(api.answer).not.toHaveBeenCalled();
    }
    fireEvent.change(input, { target: { value: 'xue2xi2' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.check })); });
    expect(api.answer).toHaveBeenCalledExactlyOnceWith('session', 'first', 'correct');
    expect(screen.getByText('学习')).toBeTruthy();
    expect(screen.getByRole('heading', { name: p.correct })).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(1200); });
    expect(screen.getByRole('heading', { name: p.completed })).toBeTruthy();
    expect(screen.getByText(/Пройдено: 1 из 1/u)).toBeTruthy();
  });

  test('a skip reveals the answer and waits for explicit Next', async () => {
    vi.useFakeTimers();
    const initial = session();
    api.answer.mockResolvedValue({ ...initial, answeredCount: 1, skipped: 1 });
    render(<Harness initial={initial} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.skip })); });
    expect(api.answer).toHaveBeenCalledExactlyOnceWith('session', 'first', 'skipped');
    expect(screen.getByText('学习')).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(screen.getByText(p.skipped)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: p.next }));
    expect(screen.getByRole('heading', { name: 'пить' })).toBeTruthy();
    expect((screen.getByRole('textbox', { name: p.answer }) as HTMLInputElement).value).toBe('');
  });

  test('a failed write keeps the typed response and allows retry', async () => {
    api.answer.mockRejectedValue(new Error('disk unavailable'));
    render(<Harness initial={session()} />);
    fireEvent.change(screen.getByRole('textbox', { name: p.answer }), { target: { value: '学习' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.check })); });
    expect(screen.getByRole('alert').textContent).toContain(p.saveError);
    expect((screen.getByRole('textbox', { name: p.answer }) as HTMLInputElement).value).toBe('学习');
    expect((screen.getByRole('button', { name: p.check }) as HTMLButtonElement).disabled).toBe(false);
  });

  test('interrupt is available even while an answer is being persisted', async () => {
    let resolve!: (value: SessionView) => void;
    api.answer.mockImplementation(() => new Promise<SessionView>((done) => { resolve = done; }));
    const initial = session();
    render(<Harness initial={initial} />);
    fireEvent.change(screen.getByRole('textbox', { name: p.answer }), { target: { value: '学习' } });
    fireEvent.click(screen.getByRole('button', { name: p.check }));
    const interrupt = screen.getAllByRole('button', { name: p.interrupt }).at(-1)!;
    expect((interrupt as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { fireEvent.click(interrupt); });
    expect(api.close).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({ ...initial, answeredCount: 1, correct: 1 }); });
  });

  test('Chinese IME confirmation does not accidentally submit the answer', async () => {
    const initial = session();
    api.answer.mockResolvedValue({ ...initial, answeredCount: 1, correct: 1 });
    render(<Harness initial={initial} />);
    const input = screen.getByRole('textbox', { name: p.answer });
    fireEvent.change(input, { target: { value: '学习' } });
    fireEvent.compositionStart(input); fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, isComposing: true });
    expect(api.answer).not.toHaveBeenCalled();
    fireEvent.compositionEnd(input);
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter', keyCode: 13, isComposing: false }); });
    expect(api.answer).toHaveBeenCalledExactlyOnceWith('session', 'first', 'correct');
  });

  test('temporarily hidden images are never loaded, including older sessions with images enabled', () => {
    const initial = session([{ ...first, hasImage: true }]);
    render(<Harness initial={{ ...initial, options: { ...initial.options, showImages: true } }} />);
    expect(screen.queryByAltText(p.imageAlt)).toBeNull();
    expect(api.getImageData).not.toHaveBeenCalled();
  });

  test('an interrupted session shows only persisted counts', () => {
    render(<Harness initial={{ ...session(), state: 'interrupted', answeredCount: 1, correct: 1, skipped: 0 }} />);
    expect(screen.getByRole('heading', { name: p.interrupted })).toBeTruthy();
    expect(screen.getByText(/Пройдено: 1 из 2/u)).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText(p.interruptedHelp)).toBeTruthy();
  });
});

describe('manual launch', () => {
  const language = { code: 'en', name: 'Английский', direction: 'ltr' as const };
  const callbacks = () => ({ online: true, onStarted: vi.fn(), onOpenWords: vi.fn(), onAddCard: vi.fn(), onBusyChange: vi.fn() });

  test('offline practice starts with the selected direction and local cards', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    api.getCards.mockResolvedValue([word('first'), word('second')]);
    api.start.mockResolvedValue(session());
    const props = callbacks();
    render(<PracticeLauncher language={language} preferences={DEFAULT_PREFERENCES} session={null} {...props} />);
    fireEvent.change(screen.getByRole('combobox', { name: p.direction }), { target: { value: 'to-foreign' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.start })); });
    expect(api.start).toHaveBeenCalledTimes(1);
    const [options, items] = api.start.mock.calls[0];
    expect(options.direction).toBe('to-foreign'); expect(options.size).toBe(20); expect(items).toHaveLength(2);
    expect(api.open).toHaveBeenCalledTimes(1); expect(props.onStarted).toHaveBeenCalledTimes(1);
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  test('an active session is resumed without replacing its queue or direction', async () => {
    render(<PracticeLauncher language={language} preferences={DEFAULT_PREFERENCES} session={session()} {...callbacks()} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.continue })); });
    expect(api.start).not.toHaveBeenCalled(); expect(api.getCards).not.toHaveBeenCalled(); expect(api.open).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  test('an empty library opens a modal with direct creation and a close action', async () => {
    api.getCards.mockResolvedValue([]);
    const props = callbacks();
    render(<PracticeLauncher language={language} preferences={DEFAULT_PREFERENCES} session={null} {...props} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.start })); });
    expect(screen.getByRole('dialog', { name: p.noWords })).toBeTruthy(); expect(api.start).not.toHaveBeenCalled();
    expect(api.history).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: p.close }).at(-1)!);
    expect(screen.queryByRole('dialog')).toBeNull(); expect(props.onAddCard).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.start })); });
    fireEvent.click(screen.getByRole('button', { name: p.addFirst }));
    expect(props.onAddCard).toHaveBeenCalledTimes(1); expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('an empty offline library explains the connection requirement and allows closing', async () => {
    api.getCards.mockResolvedValue([]);
    const props = callbacks();
    render(<PracticeLauncher language={language} preferences={DEFAULT_PREFERENCES} session={null} {...props} online={false} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.start })); });
    expect(screen.getByText(p.addFirstOffline)).toBeTruthy();
    expect((screen.getByRole('button', { name: p.addFirst }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getAllByRole('button', { name: p.close }).at(-1)!);
    expect(screen.queryByRole('dialog')).toBeNull(); expect(props.onAddCard).not.toHaveBeenCalled();
  });

  test('pinyin-only mode excludes cards without a reading and offers an explanation', async () => {
    api.getCards.mockResolvedValue([{ ...word('zh'), sourceLanguage: 'zh', sourceText: '学习' }]);
    render(<PracticeLauncher language={{ code: 'zh', name: 'Китайский', direction: 'ltr' }} preferences={{ ...DEFAULT_PREFERENCES, chinesePrompt: 'pinyin' }} session={null} {...callbacks()} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.start })); });
    expect(screen.getByText(p.readingHelp)).toBeTruthy(); expect(api.start).not.toHaveBeenCalled();
  });
});
