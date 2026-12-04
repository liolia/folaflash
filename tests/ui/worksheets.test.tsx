import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Card } from '../../src/domain/models';
import { WorksheetPreview } from '../../src/features/printing/WorksheetPreview';
import { worksheetText as t } from '../../src/features/printing/worksheet-text';
import { printText as p } from '../../src/features/printing/text';
const api = vi.hoisted(() => ({ fit: vi.fn(), print: vi.fn(), font: vi.fn() }));
vi.mock('../../src/features/printing/fit-worksheet', () => ({ fitWorksheetText: api.fit }));
vi.mock('../../src/features/printing/platform', () => ({ printFlashcards: api.print }));
vi.mock('../../src/features/printing/worksheet-font', () => ({ ensureWorksheetFont: api.font }));
const cards = ['米饭', '杯子'].map((sourceText, i): Card => ({ id: String(i), sourceLanguage: 'zh', targetLanguage: 'ru', sourceText, translations: ['перевод'],
  transcription: null, note: null, example: null, status: 'learning', partsOfSpeech: [], forms: [{ id: `f${i}`, cardId: String(i), role: 'reading', text: 'pīnyīn', notation: 'pinyin', script: null, metadata: {}, createdAt: '1', updatedAt: '1', deletedAt: null, revision: 1 }], assets: [], createdAt: '1', updatedAt: '1', deletedAt: null, revision: 1 }));
beforeEach(() => {
  vi.clearAllMocks(); api.fit.mockReturnValue([]); api.print.mockResolvedValue(undefined); api.font.mockResolvedValue(undefined);
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(cleanup);
test('worksheet settings generate chosen repetitions, independent captions and per-word rows', async () => {
  const close = vi.fn(); await act(async () => { render(<WorksheetPreview cards={cards} hiddenCount={1} onClose={close} />); });
  expect((screen.getByRole('combobox', { name: t.cellSize }) as HTMLSelectElement).value).toBe('20');
  expect(screen.getByText(/скрытые фильтрами: 1/u)).toBeTruthy();
  expect(document.querySelector('.flashcard-print-output')).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: t.mode }), { target: { value: 'guided' } });
  fireEvent.change(screen.getByRole('combobox', { name: t.rows }), { target: { value: '2' } });
  fireEvent.click(screen.getByText(t.individual));
  fireEvent.change(screen.getByRole('combobox', { name: t.rowsFor.replace('{word}', '米饭') }), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('checkbox', { name: t.reading }));
  fireEvent.click(screen.getByRole('checkbox', { name: t.translation }));
  fireEvent.click(screen.getByRole('button', { name: p.preview }));
  await waitFor(() => expect((screen.getByRole('button', { name: p.print }) as HTMLButtonElement).disabled).toBe(false));
  const output = document.querySelector('.flashcard-print-output')!;
  expect(output.querySelectorAll('.ws-row')).toHaveLength(5);
  expect(output.querySelectorAll('[data-ink="black"]')).toHaveLength(10);
  expect(output.querySelectorAll('[data-ink="gray"]')).toHaveLength(20);
  expect(output.querySelectorAll('.ws-reading, .ws-translation')).toHaveLength(0);
  expect(api.print).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: p.backSelection })); expect(close).toHaveBeenCalledTimes(1);
});
test('larger cells clamp row counts, global rows replace overrides and empty spare cells remain in tracing mode', async () => {
  await act(async () => { render(<WorksheetPreview cards={cards} hiddenCount={0} onClose={vi.fn()} />); });
  fireEvent.change(screen.getByRole('combobox', { name: t.rows }), { target: { value: '13' } });
  fireEvent.change(screen.getByRole('combobox', { name: t.cellSize }), { target: { value: '25' } });
  expect((screen.getByRole('combobox', { name: t.rows }) as HTMLSelectElement).value).toBe('10');
  fireEvent.click(screen.getByText(t.individual));
  fireEvent.change(screen.getByRole('combobox', { name: t.rowsFor.replace('{word}', '米饭') }), { target: { value: '5' } });
  fireEvent.change(screen.getByRole('combobox', { name: t.rows }), { target: { value: '1' } });
  expect((screen.getByRole('combobox', { name: t.rowsFor.replace('{word}', '米饭') }) as HTMLSelectElement).value).toBe('1');
  fireEvent.change(screen.getByRole('combobox', { name: t.cellSize }), { target: { value: '15' } });
  fireEvent.change(screen.getByRole('combobox', { name: t.mode }), { target: { value: 'trace' } });
  fireEvent.click(screen.getByRole('button', { name: p.preview }));
  await waitFor(() => expect((screen.getByRole('button', { name: p.print }) as HTMLButtonElement).disabled).toBe(false));
  const output = document.querySelector('.flashcard-print-output')!;
  expect(output.querySelectorAll('[data-ink="gray"]')).toHaveLength(24);
  expect(output.querySelectorAll('[data-ink="empty"]')).toHaveLength(2);
});
test('oversized words can use smaller cells, and a failed native print can be retried', async () => {
  await act(async () => { render(<WorksheetPreview cards={[{ ...cards[0], sourceText: '一二三四五六七八九十百' }]} hiddenCount={0} onClose={vi.fn()} />); });
  expect(screen.getByRole('alert').textContent).toContain('10 клеток');
  expect((screen.getByRole('button', { name: p.preview }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByRole('combobox', { name: t.cellSize }), { target: { value: '15' } });
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: p.preview }));
  await waitFor(() => expect((screen.getByRole('button', { name: p.print }) as HTMLButtonElement).disabled).toBe(false));
  api.print.mockRejectedValueOnce(new Error('printer unavailable'));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.print })); });
  expect(screen.getByRole('alert').textContent).toContain(p.printError);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: p.print })); });
  expect(api.print).toHaveBeenCalledTimes(2);
});
test('a caption that does not fit blocks printing and can be changed without losing chosen settings', async () => {
  api.fit.mockReturnValue(['0']);
  await act(async () => { render(<WorksheetPreview cards={cards} hiddenCount={0} onClose={vi.fn()} />); });
  fireEvent.click(screen.getByRole('button', { name: p.preview }));
  await screen.findByRole('alert');
  expect((screen.getByRole('button', { name: p.print }) as HTMLButtonElement).disabled).toBe(true);
  expect(api.print).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: p.settings }));
  expect((screen.getByRole('combobox', { name: t.cellSize }) as HTMLSelectElement).value).toBe('20');
  fireEvent.click(screen.getByRole('checkbox', { name: t.translation }));
  api.fit.mockReturnValue([]);
  fireEvent.click(screen.getByRole('button', { name: p.preview }));
  await waitFor(() => expect((screen.getByRole('button', { name: p.print }) as HTMLButtonElement).disabled).toBe(false));
});

test('missing KaiTi is explicit, never silently substitutes a font, and allows a deliberate system choice', async () => {
  api.font.mockRejectedValueOnce(new Error('font missing'));
  await act(async () => { render(<WorksheetPreview cards={cards} hiddenCount={0} onClose={vi.fn()} />); });
  expect(screen.getByRole('alert').textContent).toContain(t.fontUnavailable);
  expect((screen.getByRole('combobox', { name: t.font }) as HTMLSelectElement).value).toBe('kaiti');
  expect((screen.getByRole('button', { name: p.preview }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: t.font }), { target: { value: 'system' } }); });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(api.font).toHaveBeenLastCalledWith('system');
  fireEvent.click(screen.getByRole('button', { name: p.preview }));
  await waitFor(() => expect((screen.getByRole('button', { name: p.print }) as HTMLButtonElement).disabled).toBe(false));
  expect(document.querySelector('.flashcard-print-output .ws-sheet')?.getAttribute('data-font')).toBe('system');
});

test('font loading can be retried while keeping rows and other worksheet settings', async () => {
  api.font.mockRejectedValueOnce(new Error('font missing'));
  await act(async () => { render(<WorksheetPreview cards={cards} hiddenCount={0} onClose={vi.fn()} />); });
  fireEvent.change(screen.getByRole('combobox', { name: t.rows }), { target: { value: '3' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: t.retryFont })); });
  expect(screen.queryByRole('alert')).toBeNull();
  expect((screen.getByRole('combobox', { name: t.rows }) as HTMLSelectElement).value).toBe('3');
  expect((screen.getByRole('button', { name: p.preview }) as HTMLButtonElement).disabled).toBe(false);
});
