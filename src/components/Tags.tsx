import { useId, useState } from 'react';
import { availableTags, hasTags, normalizeTags, tagKey } from '../domain/tags';
import type { Tagged, TagOperation } from '../domain/tags';
import { tagText as t } from '../i18n/tags';
import { libraryText as l } from '../i18n/library';
import { ConflictError } from '../data/repository';
import { ConfirmDialog, errorMessage, Modal, Notice } from './ui';

export function TagField({ value = [], onChange, disabled = false }: { value?: string[]; onChange: (value: string[]) => void; disabled?: boolean }) {
  const help = useId();
  return <label className="tag-field">{t.field}<textarea rows={3} maxLength={10000} dir="auto" aria-label={t.field} aria-describedby={help} value={value.join('\n')} disabled={disabled} onChange={(event) => onChange(event.target.value.split(/\r\n?|\n/u))} /><small id={help}>{t.help}</small></label>;
}
export function TagBadges({ tags = [] }: Tagged) {
  const values = normalizeTags(tags);
  return values.length ? <span className="record-tags" aria-label={t.field}>{values.map((tag) => <span key={tagKey(tag)} dir="auto">{tag}</span>)}</span> : null;
}
export function TagFilter({ items, selected, onChange, disabled = false }: { items: readonly Tagged[]; selected: string[]; onChange: (tags: string[]) => void; disabled?: boolean }) {
  const [query, setQuery] = useState('');
  const options = normalizeTags([...availableTags(items), ...selected]).filter((tag) => tagKey(tag).includes(tagKey(query)));
  return <details className="tag-filter"><summary>{t.filter}{selected.length ? ` · ${selected.join(' · ')}` : ''}</summary>
    <div><input type="search" aria-label={t.search} value={query} onChange={(event) => setQuery(event.target.value)} disabled={disabled} placeholder={t.search} />
      <fieldset><legend className="visually-hidden">{t.choices}</legend><div className="tag-filter-options">{options.map((tag) => {
        const checked = selected.some((value) => tagKey(value) === tagKey(tag));
        return <label key={tagKey(tag)}><input type="checkbox" aria-label={tag} checked={checked} disabled={disabled} onChange={() => onChange(checked ? selected.filter((value) => tagKey(value) !== tagKey(tag)) : [...selected, tag])} /><span dir="auto">{tag}</span><small>{items.filter((item) => hasTags(item, [tag])).length}</small></label>;
      })}</div></fieldset>
      {!options.length && <p>{availableTags(items).length || selected.length ? t.noTagsFound : t.empty}</p>}
      {selected.length > 0 && <><p className="helper-text">{t.all}</p><button className="text-button" type="button" disabled={disabled} onClick={() => onChange([])}>{t.clear}</button></>}
    </div>
  </details>;
}
export function TagDialog({ count, hidden, online, onSave, onClose }: { count: number; hidden: number; online: boolean; onSave: (tags: string[], operation: TagOperation) => Promise<void>; onClose: () => void }) {
  const [tags, setTags] = useState<string[]>([]), [operation, setOperation] = useState<TagOperation>('add');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [conflict, setConflict] = useState(false), [discard, setDiscard] = useState(false);
  function close() { if (normalizeTags(tags).length && !conflict) setDiscard(true); else onClose(); }
  async function save() {
    if (busy || conflict || !normalizeTags(tags).length) return;
    setBusy(true); setError('');
    try { await onSave(normalizeTags(tags), operation); }
    catch (reason) { if (reason instanceof ConflictError) { setConflict(true); setError(t.conflict); } else setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  return <><Modal title={t.edit} onClose={close} busy={busy}>
    <div className="modal-body form-fields"><p>{t.selected.replace('{count}', String(count))}</p>{hidden > 0 && <p>{t.hidden.replace('{count}', String(hidden))}</p>}<p>{t.batchHelp}</p>
      <label>{t.operation}<select value={operation} disabled={busy || conflict} onChange={(event) => setOperation(event.target.value as TagOperation)}><option value="add">{t.add}</option><option value="remove">{t.remove}</option></select></label>
      <TagField value={tags} onChange={setTags} disabled={busy || conflict} />
      {!online && <Notice>{l.offlineSave}</Notice>}{error && <Notice>{error}</Notice>}
    </div><footer className="modal-actions"><button className="secondary" disabled={busy} onClick={close}>{t.back}</button><button className="primary" disabled={busy || !online || conflict || !normalizeTags(tags).length} onClick={() => { void save(); }}>{busy ? l.saving : t.save}</button></footer>
  </Modal>{discard && <ConfirmDialog title={l.discardTitle} confirm={l.discard} cancel={l.keepEditing} onConfirm={onClose} onCancel={() => setDiscard(false)}><p>{l.discardHelp}</p></ConfirmDialog>}</>;
}
