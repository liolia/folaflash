import type { CardPrintJob, PrintSide } from './model';
import { printPages, sheetCount, sheetSlots } from './model';
import { printText as t } from './text';
import { canEnlargeWord } from '../../domain/word-zoom';

export function PrintSheet({ job, sheet, side }: { job: CardPrintJob; sheet: number; side: PrintSide }) {
  return <section className="fc-sheet" data-sheet={sheet} data-side={side} aria-label={`${t.sheet.replace('{current}', String(sheet + 1)).replace('{total}', String(sheetCount(job.cards.length)))} · ${side === 'front' ? t.footerFront : t.footerBack}`}>
    <div className="fc-grid">{sheetSlots(job.cards, sheet, side).map((card, index) => <div className="fc-card" data-card-id={card?.id ?? ''} data-side={side} data-large-script={Boolean(card && side === 'front' && canEnlargeWord(card.source))} key={index} aria-label={card ? undefined : t.emptyCard}>
      {card && <div className="fc-content" style={{ fontSize: side === 'front' && canEnlargeWord(card.source) ? '32pt' : '16pt' }}>
        <p className="fc-word" dir={side === 'front' ? job.language.direction : 'ltr'} lang={side === 'back' ? 'ru' : job.language.code.startsWith('custom-') ? undefined : job.language.code}>{side === 'front' ? card.source : card.translation}</p>
        {side === 'front' && job.showReading && card.reading && <p className="fc-reading" dir="auto">{card.reading}</p>}
      </div>}
    </div>)}</div>
    <svg className="fc-cut-grid" viewBox="0 0 200 285" aria-hidden="true"><path d="M0 0H200V285H0Z M50 0V285 M100 0V285 M150 0V285 M0 57H200 M0 114H200 M0 171H200 M0 228H200" fill="none" stroke="#bbb" strokeWidth="0.2" strokeDasharray="0.8 1.2" /></svg>
  </section>;
}
export function PrintSheets({ job }: { job: CardPrintJob }) {
  return <>{printPages(job).map(({ sheet, side }) => <PrintSheet job={job} sheet={sheet} side={side} key={`${sheet}-${side}`} />)}</>;
}
