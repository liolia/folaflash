import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Card } from '../../domain/models';
import { Modal, Notice } from '../../components/ui';
import { makePrintCards } from './model';
import { defaultWorksheetOptions, makeWorksheetDocument, maxWorksheetRows, normalizeWorksheetOptions } from './worksheet-model';
import type { CellSize, WorksheetFont, WorksheetMode, WorksheetOptions } from './worksheet-model';
import { ensureWorksheetFont } from './worksheet-font';
import { WorksheetSheet, WorksheetSheets } from './WorksheetSheets';
import { fitWorksheetText } from './fit-worksheet';
import { PRINT_STYLES } from './styles';
import { WORKSHEET_STYLES } from './worksheet-styles';
import { printFlashcards } from './platform';
import { printText as p } from './text';
import { worksheetText as t } from './worksheet-text';

export function WorksheetPreview({ cards, hiddenCount, onClose }: { cards: Card[]; hiddenCount: number; onClose: () => void }) {
  const [options, setOptions] = useState(defaultWorksheetOptions);
  const [stage, setStage] = useState<'settings' | 'preview'>('settings'), [page, setPage] = useState(0);
  const [prepared, setPrepared] = useState(false), [printing, setPrinting] = useState(false), [error, setError] = useState('');
  const [overflow, setOverflow] = useState<string[]>([]), [scale, setScale] = useState(.4);
  const [fontReady, setFontReady] = useState(false), [fontError, setFontError] = useState(false), [fontAttempt, setFontAttempt] = useState(0);
  const output = useRef<HTMLDivElement>(null), paper = useRef<HTMLDivElement>(null);
  const printable = useMemo(() => makePrintCards(cards), [cards]);
  const document = useMemo(() => makeWorksheetDocument(printable, options), [printable, options]);
  const maxRows = maxWorksheetRows(options);
  const rowChoices = Array.from({ length: maxRows }, (_, index) => index + 1);
  const names = (ids: string[]) => printable.filter((card) => ids.includes(card.id)).slice(0, 3).map((card) => card.source.slice(0, 80)).join(' · ');
  function change(patch: Partial<WorksheetOptions>) { setOptions((previous) => normalizeWorksheetOptions({ ...previous, ...patch })); }

  useEffect(() => {
    let cancelled = false;
    setFontReady(false); setFontError(false);
    void ensureWorksheetFont(options.font).then(() => { if (!cancelled) setFontReady(true); }).catch(() => { if (!cancelled) setFontError(true); });
    return () => { cancelled = true; };
  }, [options.font, fontAttempt]);

  useEffect(() => {
    if (stage !== 'preview' || !fontReady) return;
    let cancelled = false;
    setPrepared(false); setError('');
    void (async () => {
      try {
        await window.document.fonts?.ready;
        if (cancelled || !output.current || !paper.current) return;
        setOverflow([...new Set([...fitWorksheetText(output.current), ...fitWorksheetText(paper.current)])]);
        setPrepared(true);
      } catch { if (!cancelled) setError(p.layoutError); }
    })();
    return () => { cancelled = true; };
  }, [stage, document, page, fontReady]);

  useEffect(() => {
    if (stage !== 'preview' || !paper.current) return;
    const current = paper.current;
    const resize = () => setScale(current.clientWidth / (210 * 96 / 25.4));
    resize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(resize); observer.observe(current);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', resize); return () => window.removeEventListener('resize', resize);
  }, [stage]);

  async function print() {
    if (!fontReady || !prepared || printing || overflow.length || document.issues.length || !output.current) return;
    setPrinting(true); setError('');
    try {
      await window.document.fonts?.ready;
      await ensureWorksheetFont(options.font);
      const failed = fitWorksheetText(output.current);
      if (failed.length) { setOverflow(failed); return; }
      await printFlashcards();
    } catch { setError(p.printError); }
    finally { setPrinting(false); }
  }

  return <>
    <Modal title={t.title} onClose={onClose} wide={stage === 'preview'} busy={printing}>
      <div className="modal-body print-settings worksheet-settings">
        <p className="print-layout-summary">{t.intro}</p>
        {stage === 'settings' ? <>
          <p role="status">{t.selected.replace('{count}', String(printable.length)).replace('{pages}', String(document.pages.length))}</p>
          {hiddenCount > 0 && <p>{p.hidden.replace('{count}', String(hiddenCount))}</p>}
          <div className="worksheet-options">
            <label>{t.font}<select value={options.font} onChange={(event) => change({ font: event.target.value as WorksheetFont })}>
              <option value="kaiti">{t.kaiti}</option><option value="system">{t.systemFont}</option>
            </select></label>
            <label>{t.cellSize}<select value={options.cellSize} onChange={(event) => change({ cellSize: Number(event.target.value) as CellSize })}>
              <option value="15">{t.small}</option><option value="20">{t.medium}</option><option value="25">{t.large}</option>
            </select></label>
            <label>{t.mode}<select value={options.mode} onChange={(event) => change({ mode: event.target.value as WorksheetMode })}>
              <option value="blank">{t.blank}</option><option value="guided">{t.guided}</option><option value="trace">{t.trace}</option>
            </select></label>
            <label>{t.rows}<select value={options.rows} onChange={(event) => change({ rows: Number(event.target.value), rowsByCard: {} })}>
              {rowChoices.map((rows) => <option value={rows} key={rows}>{rows}</option>)}
            </select></label>
          </div>
          {!fontReady && !fontError && <p role="status">{t.fontLoading}</p>}
          {fontError && <Notice>{t.fontUnavailable} <button className="text-button" onClick={() => setFontAttempt((value) => value + 1)}>{t.retryFont}</button></Notice>}
          <p className="helper-text">{t.repetitionHelp}</p><p className="helper-text">{t.rowsHelp}</p>
          <div className="worksheet-caption-options"><label className="checkbox-label"><input type="checkbox" checked={options.showReading} onChange={(event) => change({ showReading: event.target.checked })} />{t.reading}</label>
            <label className="checkbox-label"><input type="checkbox" checked={options.showTranslation} onChange={(event) => change({ showTranslation: event.target.checked })} />{t.translation}</label></div>
          <details className="worksheet-individual"><summary>{t.individual}</summary><div>{printable.map((card) => <label key={card.id}><span lang="zh">{card.source}</span>
            <select aria-label={t.rowsFor.replace('{word}', card.source)} value={options.rowsByCard[card.id] ?? options.rows} onChange={(event) => change({ rowsByCard: { ...options.rowsByCard, [card.id]: Number(event.target.value) } })}>
              {rowChoices.map((rows) => <option value={rows} key={rows}>{rows}</option>)}
            </select></label>)}</div></details>
          {document.issues.length > 0 && <Notice>{t.tooLong.replace('{columns}', String(document.columns))} {names(document.issues.map((issue) => issue.id))}</Notice>}
        </> : <>
          <div className="print-preview-controls"><div className="print-sheet-navigation"><button className="secondary" disabled={printing || page === 0} onClick={() => setPage((value) => value - 1)}>{p.previous}</button>
            <span aria-live="polite">{p.sheet.replace('{current}', String(page + 1)).replace('{total}', String(document.pages.length))}</span>
            <button className="secondary" disabled={printing || page === document.pages.length - 1} onClick={() => setPage((value) => value + 1)}>{p.next}</button></div></div>
          <div className="print-preview-paper" ref={paper}><div className="print-preview-scaled" style={{ transform: `scale(${scale})` }}><WorksheetSheet document={document} page={page} /></div></div>
          {!prepared && !error && <p role="status">{p.preparing}</p>}
          {overflow.length > 0 && <Notice>{t.textOverflow} {names(overflow)}</Notice>}
        </>}
        <p className="print-instructions">{t.printHelp}</p>
        {error && <Notice>{error}</Notice>}
      </div>
      <footer className="modal-actions"><button className="secondary" disabled={printing} onClick={onClose}>{p.backSelection}</button>
        {stage === 'settings' ? <button className="primary" disabled={!fontReady || !document.pages.length || Boolean(document.issues.length)} onClick={() => { setPage(0); setStage('preview'); }}>{p.preview}</button>
          : <><button className="secondary" disabled={printing} onClick={() => setStage('settings')}>{p.settings}</button><button className="primary" disabled={printing || !fontReady || !prepared || Boolean(overflow.length)} onClick={() => { void print(); }}>{p.print}</button></>}
      </footer>
    </Modal>
    {stage === 'preview' && createPortal(<><style>{PRINT_STYLES + WORKSHEET_STYLES}</style><div className="flashcard-print-output" ref={output} aria-hidden="true"><WorksheetSheets document={document} /></div></>, window.document.body)}
  </>;
}
