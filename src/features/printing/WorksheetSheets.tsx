import type { WorksheetDocument } from './worksheet-model';
import { worksheetCells } from './worksheet-model';
import { worksheetText as t } from './worksheet-text';

function WritingRow({ characters, document }: { characters: string[]; document: WorksheetDocument }) {
  const { columns, options: { cellSize, mode } } = document;
  const width = columns * cellSize, half = cellSize / 2;
  const borders = [`M0 0H${width}V${cellSize}H0Z`, ...Array.from({ length: columns - 1 }, (_, index) => `M${(index + 1) * cellSize} 0V${cellSize}`)].join(' ');
  const guides = Array.from({ length: columns }, (_, index) => {
    const x = index * cellSize;
    return `M${x} ${half}h${cellSize} M${x + half} 0V${cellSize} M${x} 0l${cellSize} ${cellSize} M${x} ${cellSize}l${cellSize} -${cellSize}`;
  }).join(' ');
  return <div className="ws-row" style={{ width: `${width}mm`, height: `${cellSize}mm` }}>
    {worksheetCells(characters, columns, mode).map((cell, index) => <span className={`ws-character ws-${cell.ink}`} key={index} data-ink={cell.ink}
      style={{ width: `${cellSize}mm`, height: `${cellSize}mm`, fontSize: `${cellSize * (document.options.font === 'kaiti' ? .95 : .7)}mm` }} lang="zh">{cell.text}</span>)}
    <svg className="ws-guides" viewBox={`0 0 ${width} ${cellSize}`} aria-hidden="true"><path d={borders} fill="none" stroke="#b7b7b7" strokeWidth="0.16" /><path d={guides} fill="none" stroke="#d0d0d0" strokeWidth="0.12" strokeDasharray="0.65 0.8" /></svg>
  </div>;
}
export function WorksheetSheet({ document, page }: { document: WorksheetDocument; page: number }) {
  return <section className="fc-sheet ws-sheet" data-sheet={page} data-font={document.options.font} aria-label={t.sheetLabel.replace('{current}', String(page + 1)).replace('{total}', String(document.pages.length))}>
    <div className="ws-blocks">{document.pages[page]?.blocks.map((block) => <div className="ws-block" key={block.card.id} data-card-id={block.card.id} style={{ height: `${block.height}mm` }}>
      <div className="ws-caption" style={{ height: `${document.headerHeight}mm` }}><div className="ws-caption-content">
        <p className="ws-word"><span lang="zh">{block.card.source}</span>{document.options.showReading && block.card.reading && <span className="ws-reading">{block.card.reading}</span>}</p>
        {document.options.showTranslation && <p className="ws-translation" lang="ru">{block.card.translation}</p>}
      </div></div>
      {Array.from({ length: block.rows }, (_, index) => <WritingRow characters={block.characters} document={document} key={index} />)}
    </div>)}</div>
  </section>;
}
export function WorksheetSheets({ document }: { document: WorksheetDocument }) {
  return <>{document.pages.map((_, page) => <WorksheetSheet document={document} page={page} key={page} />)}</>;
}
