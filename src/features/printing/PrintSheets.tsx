import type { CardPrintJob, PrintSide } from './model';
import { printPages, sheetCount, sheetSlots } from './model';
import { printText as t } from './text';

export function PrintSheet({ job, sheet, side }: { job: CardPrintJob; sheet: number; side: PrintSide }) {
  return <section className="fc-sheet" data-sheet={sheet} data-side={side} aria-label={`${t.sheet.replace('{current}', String(sheet + 1)).replace('{total}', String(sheetCount(job.cards.length)))} · ${side === 'front' ? t.footerFront : t.footerBack}`}>
    <div className="fc-grid">{sheetSlots(job.cards, sheet, side).map((card, index) => <div className="fc-card" data-card-id={card?.id ?? ''} data-side={side} key={index} aria-label={card ? undefined : t.emptyCard}>
      {card && <div className="fc-content" style={{ fontSize: side === 'front' ? '32pt' : '20pt' }}>
        <p className="fc-word" dir={side === 'front' ? job.language.direction : 'ltr'} lang={side === 'back' ? 'ru' : job.language.code.startsWith('custom-') ? undefined : job.language.code}>{side === 'front' ? card.source : card.translation}</p>
        {side === 'front' && job.showReading && card.reading && <p className="fc-reading" dir="auto">{card.reading}</p>}
      </div>}
    </div>)}</div>
    <svg className="fc-cut-grid" viewBox="0 0 160 250" aria-hidden="true"><path d="M0 0H160V250H0Z M40 0V250 M80 0V250 M120 0V250 M0 50H160 M0 100H160 M0 150H160 M0 200H160" fill="none" stroke="#888" strokeWidth="0.18" /></svg>
    <footer className="fc-footer"><span>{side === 'front' ? t.footerFront : t.footerBack} · {sheet + 1}/{sheetCount(job.cards.length)}</span><span>{t.footerHint}</span></footer>
  </section>;
}
export function PrintSheets({ job }: { job: CardPrintJob }) {
  return <>{printPages(job).map(({ sheet, side }) => <PrintSheet job={job} sheet={sheet} side={side} key={`${sheet}-${side}`} />)}</>;
}
