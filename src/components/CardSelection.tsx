import { useEffect, useRef } from 'react';
import { libraryText as l } from '../i18n/library';
import { tagText } from '../i18n/tags';

export function CardSelection({ count, hidden, found, allFound, someFound, chinese, online, busy, onToggleFound, onClear, onDone, onDelete, onPrint, onWorksheets, onTags }: {
  count: number; hidden: number; found: number; allFound: boolean; someFound: boolean; chinese: boolean; online: boolean; busy: boolean;
  onToggleFound: (checked: boolean) => void; onClear: () => void; onDone: () => void; onDelete: () => void; onPrint: () => void; onWorksheets: () => void; onTags: () => void;
}) {
  const all = useRef<HTMLInputElement>(null);
  useEffect(() => { if (all.current) all.current.indeterminate = someFound && !allFound; }, [allFound, someFound]);
  return <section className="selection-toolbar" aria-label={l.selection}>
    <div className="selection-heading"><p role="status" aria-live="polite" aria-atomic="true">{l.selectedCount.replace('{count}', String(count))}
      {hidden > 0 && <small>{l.selectedHidden.replace('{count}', String(hidden))}</small>}</p>
      <button className="secondary" disabled={busy} onClick={onDone}>{l.finishSelection}</button></div>
    <div className="selection-actions">
      <label className="selection-all"><input ref={all} type="checkbox" checked={allFound} disabled={busy || !found} onChange={(event) => onToggleFound(event.target.checked)} />{l.selectFound.replace('{count}', String(found))}</label>
      <button className="text-button" disabled={busy || !count} onClick={onClear}>{l.clearSelection}</button>
      <button className="secondary" disabled={busy || !count || !online} onClick={onTags}>{tagText.edit}</button>
      <button className="danger" disabled={busy || !count || !online} onClick={onDelete}>{l.deleteSelected.replace('{count}', String(count))}</button>
      <button className="secondary" disabled={busy || !count} onClick={onPrint}>{l.printCards}</button>
      {chinese && <button className="secondary" disabled={busy || !count} onClick={onWorksheets}>{l.printWorksheets}</button>}
    </div>
    <p className="selection-hint">{l.selectionHint}</p>
  </section>;
}
