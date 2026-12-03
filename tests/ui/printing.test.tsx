import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Card } from '../../src/domain/models';
import { CardPrintPreview } from '../../src/features/printing/CardPrintPreview';
import { printText as t } from '../../src/features/printing/text';
const api = vi.hoisted(() => ({ fit: vi.fn(), print: vi.fn() }));
vi.mock('../../src/features/printing/fit-text', () => ({ fitPrintText: api.fit }));
vi.mock('../../src/features/printing/platform', () => ({ printFlashcards: api.print }));
const language = { code: 'zh', name: 'Китайский', direction: 'ltr' as const };
const cards = Array.from({ length: 21 }, (_, i): Card => ({ id: String(i), sourceLanguage: 'zh', targetLanguage: 'ru', sourceText: `字${i}`, translations: [`перевод ${i}`],
  transcription: null, note: null, example: null, status: 'learning', partsOfSpeech: [], forms: [{ id: `f${i}`, cardId: String(i), role: 'reading', text: 'zì', notation: 'pinyin', script: null, metadata: {}, createdAt: '1', updatedAt: '1', deletedAt: null, revision: 1 }], assets: [], createdAt: '1', updatedAt: '1', deletedAt: null, revision: 1 }));
beforeEach(() => {
  vi.clearAllMocks(); api.fit.mockReturnValue([]); api.print.mockResolvedValue(undefined);
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(cleanup);
test('partial sheets are explicit, pinyin is optional, and the printable DOM retains all empty cells', async () => {
  const close = vi.fn(); render(<CardPrintPreview cards={cards} language={language} hiddenCount={2} onClose={close} />);
  expect(screen.getByText(/Последний лист заполнен на 1 из 20/u)).toBeTruthy();
  expect(screen.getByText(/скрытые фильтрами: 2/u)).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: t.showReading }));
  fireEvent.click(screen.getByRole('button', { name: t.continuePartial }));
  await waitFor(() => expect((screen.getByRole('button', { name: t.print }) as HTMLButtonElement).disabled).toBe(false));
  const output = document.querySelector('.flashcard-print-output')!;
  expect(output.querySelectorAll('.fc-sheet')).toHaveLength(4);
  expect(output.querySelectorAll('.fc-card')).toHaveLength(80);
  expect(output.querySelectorAll('.fc-reading')).toHaveLength(0);
  expect(output.querySelectorAll('.fc-sheet[data-sheet="1"] .fc-card[data-card-id=""]')).toHaveLength(38);
  expect(api.print).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: t.backSelection })); expect(close).toHaveBeenCalledTimes(1);
});
test('single-side output respects settings and print is a deliberate action with retryable failures', async () => {
  render(<CardPrintPreview cards={cards.slice(0, 20)} language={language} hiddenCount={0} onClose={vi.fn()} />);
  fireEvent.change(screen.getByRole('combobox', { name: t.sides }), { target: { value: 'back' } });
  fireEvent.click(screen.getByRole('button', { name: t.preview }));
  await waitFor(() => expect((screen.getByRole('button', { name: t.print }) as HTMLButtonElement).disabled).toBe(false));
  expect(document.querySelectorAll('.flashcard-print-output .fc-sheet')).toHaveLength(1);
  expect(document.querySelector('.flashcard-print-output .fc-sheet')?.getAttribute('data-side')).toBe('back');
  api.print.mockRejectedValueOnce(new Error('unsupported'));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: t.print })); });
  expect(screen.getByRole('alert').textContent).toContain(t.printError);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: t.print })); });
  expect(api.print).toHaveBeenCalledTimes(2);
});
test('text that does not fit blocks printing and can be removed by returning to selection', async () => {
  api.fit.mockReturnValue(['0']); const close = vi.fn();
  render(<CardPrintPreview cards={cards.slice(0, 1)} language={language} hiddenCount={0} onClose={close} />);
  fireEvent.click(screen.getByRole('button', { name: t.continuePartial }));
  await screen.findByRole('alert');
  expect((screen.getByRole('button', { name: t.print }) as HTMLButtonElement).disabled).toBe(true);
  expect(api.print).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: t.backSelection })); expect(close).toHaveBeenCalledTimes(1);
});
