import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Card, StudyLanguage } from '../../domain/models';
import { Modal, Notice } from '../../components/ui';
import type { CardPrintJob, PrintSide, PrintSides } from './model';
import { emptySlots, makePrintCards, sheetCount } from './model';
import { fitPrintText } from './fit-text';
import { printFlashcards } from './platform';
import { PrintSheet, PrintSheets } from './PrintSheets';
import { PRINT_STYLES } from './styles';
import { printText as t } from './text';

export function CardPrintPreview({ cards, language, hiddenCount, onClose }: { cards: Card[]; language: StudyLanguage; hiddenCount: number; onClose: () => void }) {
  const [stage, setStage] = useState<'settings' | 'preview'>('settings');
  const [showReading, setShowReading] = useState(language.code === 'zh');
  const [sides, setSides] = useState<PrintSides>('both'), [face, setFace] = useState<PrintSide>('front'), [sheet, setSheet] = useState(0);
  const [prepared, setPrepared] = useState(false), [printing, setPrinting] = useState(false), [error, setError] = useState('');
  const [overflow, setOverflow] = useState<string[]>([]), [scale, setScale] = useState(.4);
  const output = useRef<HTMLDivElement>(null), paper = useRef<HTMLDivElement>(null);
  const job = useMemo<CardPrintJob>(() => ({ language, cards: makePrintCards(cards), showReading: language.code === 'zh' && showReading, sides }), [cards, language, showReading, sides]);
  const total = sheetCount(job.cards.length), empty = emptySlots(job.cards.length);
  const previewSide = sides === 'both' ? face : sides;

  useEffect(() => {
    if (stage !== 'preview') return;
    let cancelled = false;
    setPrepared(false); setError('');
    void (async () => {
      try {
        await document.fonts?.ready;
        if (cancelled || !output.current || !paper.current) return;
        const failed = [...new Set([...fitPrintText(output.current), ...fitPrintText(paper.current)])];
        setOverflow(failed); setPrepared(true);
      } catch { if (!cancelled) setError(t.layoutError); }
    })();
    return () => { cancelled = true; };
  }, [stage, job, sheet, previewSide]);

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
    if (!prepared || printing || overflow.length || !output.current) return;
    setPrinting(true); setError('');
    try {
      await document.fonts?.ready;
      const failed = fitPrintText(output.current);
      if (failed.length) { setOverflow(failed); return; }
      await printFlashcards();
    } catch { setError(t.printError); }
    finally { setPrinting(false); }
  }

  return <>
    <Modal title={t.title} onClose={onClose} wide={stage === 'preview'} busy={printing}>
      <div className="modal-body print-settings">
        <p className="print-layout-summary">{t.layout}</p>
        {stage === 'settings' ? <>
          <p>{t.intro}</p><p>{t.selected.replace('{count}', String(job.cards.length)).replace('{sheets}', String(total))}</p>
          {hiddenCount > 0 && <p>{t.hidden.replace('{count}', String(hiddenCount))}</p>}
          {language.code === 'zh' && <label className="checkbox-label print-reading-toggle"><input type="checkbox" checked={showReading} onChange={(event) => setShowReading(event.target.checked)} />{t.showReading}</label>}
          <label className="print-sides">{t.sides}<select value={sides} onChange={(event) => setSides(event.target.value as PrintSides)}><option value="both">{t.both}</option><option value="front">{t.front}</option><option value="back">{t.back}</option></select></label>
          {empty > 0 && <div className="print-partial" role="status">{t.incomplete.replace('{count}', String(20 - empty)).replace('{empty}', String(empty))}</div>}
          <p className="helper-text">{t.footprint}</p>
        </> : <>
          <div className="print-preview-controls"><div className="print-sheet-navigation"><button className="secondary" disabled={printing || sheet === 0} onClick={() => setSheet((value) => value - 1)}>{t.previous}</button>
            <span aria-live="polite">{t.sheet.replace('{current}', String(sheet + 1)).replace('{total}', String(total))}</span><button className="secondary" disabled={printing || sheet === total - 1} onClick={() => setSheet((value) => value + 1)}>{t.next}</button></div>
            {sides === 'both' && <div className="print-face-toggle" role="group" aria-label={t.sides}>{(['front', 'back'] as const).map((side) => <button className="secondary" key={side} aria-pressed={face === side} disabled={printing} onClick={() => setFace(side)}>{side === 'front' ? t.footerFront : t.footerBack}</button>)}</div>}
          </div>
          <div className="print-preview-paper" ref={paper}><div className="print-preview-scaled" style={{ transform: `scale(${scale})` }}><PrintSheet job={job} sheet={sheet} side={previewSide} /></div></div>
          {!prepared && !error && <p role="status">{t.preparing}</p>}
          {overflow.length > 0 && <Notice>{t.tooLong} {job.cards.filter((card) => overflow.includes(card.id)).slice(0, 3).map((card) => card.source.slice(0, 80)).join(' · ')}</Notice>}
        </>}
        <p className="print-instructions">{t.instructions}</p><p className="helper-text">{t.manual}</p>
        {error && <Notice>{error}</Notice>}
      </div>
      <footer className="modal-actions"><button className="secondary" disabled={printing} onClick={onClose}>{t.backSelection}</button>
        {stage === 'settings' ? <button className="primary" disabled={!job.cards.length} onClick={() => { setSheet(0); setStage('preview'); }}>{empty ? t.continuePartial : t.preview}</button>
          : <><button className="secondary" disabled={printing} onClick={() => setStage('settings')}>{t.settings}</button><button className="primary" disabled={printing || !prepared || Boolean(error && !prepared) || Boolean(overflow.length)} onClick={() => { void print(); }}>{t.print}</button></>}
      </footer>
    </Modal>
    {stage === 'preview' && createPortal(<><style>{PRINT_STYLES}</style><div className="flashcard-print-output" ref={output} aria-hidden="true"><PrintSheets job={job} /></div></>, document.body)}
  </>;
}
