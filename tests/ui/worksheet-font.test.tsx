import { beforeEach, afterEach, expect, test, vi } from 'vitest';
const api = vi.hoisted(() => ({ url: vi.fn(), load: vi.fn(), add: vi.fn(), create: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ convertFileSrc: api.url }));
const fontDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks();
  api.url.mockReturnValue('worksheet-font://localhost/kaiti.ttf');
  api.load.mockResolvedValue({ family: 'MezhduDelomKaiTi' });
  vi.stubGlobal('FontFace', class {
    constructor(family: string, source: string) { api.create(family, source); }
    load() { return api.load(); }
  });
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: api.add, ready: Promise.resolve() } });
});
afterEach(() => {
  vi.unstubAllGlobals(); vi.useRealTimers();
  if (fontDescriptor) Object.defineProperty(document, 'fonts', fontDescriptor);
  else Reflect.deleteProperty(document, 'fonts');
});
test('KaiTi is loaded from the fixed local resource once and shared by concurrent previews', async () => {
  const { ensureWorksheetFont } = await import('../../src/features/printing/worksheet-font');
  const first = ensureWorksheetFont('kaiti'), second = ensureWorksheetFont('kaiti');
  expect(first).toBe(second); await first;
  expect(api.url).toHaveBeenCalledExactlyOnceWith('kaiti.ttf', 'worksheet-font');
  expect(api.load).toHaveBeenCalledTimes(1); expect(api.add).toHaveBeenCalledTimes(1);
  expect(ensureWorksheetFont('kaiti')).toBe(first);
  expect(api.create.mock.calls[0][1]).toContain('worksheet-font://localhost/kaiti.ttf');
});
test('a failed local font load is retryable and system fonts do not need a local font file', async () => {
  const { ensureWorksheetFont } = await import('../../src/features/printing/worksheet-font');
  api.load.mockRejectedValueOnce(new Error('not installed'));
  await expect(ensureWorksheetFont('kaiti')).rejects.toThrow('not installed');
  expect(api.add).not.toHaveBeenCalled();
  await ensureWorksheetFont('system'); expect(api.load).toHaveBeenCalledTimes(1);
  await ensureWorksheetFont('kaiti'); expect(api.load).toHaveBeenCalledTimes(2); expect(api.add).toHaveBeenCalledTimes(1);
});
test('an unresponsive font provider times out and releases the cache for a retry', async () => {
  vi.useFakeTimers();
  const { ensureWorksheetFont } = await import('../../src/features/printing/worksheet-font');
  api.load.mockImplementationOnce(() => new Promise(() => {}));
  const failure = expect(ensureWorksheetFont('kaiti')).rejects.toThrow('timed out');
  await vi.advanceTimersByTimeAsync(15000); await failure;
  await ensureWorksheetFont('kaiti'); expect(api.add).toHaveBeenCalledTimes(1);
});
