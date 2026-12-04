import { useState } from 'react';
import type { Card, StudyLanguage } from '../domain/models';
import type { ImportRow } from '../domain/import';
import { duplicateRows, looksLikeChinese, MAX_IMPORT_ROWS, parseWordList } from '../domain/import';
import { emptyDraft } from '../domain/card-draft';
import { repository } from '../data/repository';
import { requireConnection } from '../platform/network';
import { libraryText as l } from '../i18n/library';
import { ConfirmDialog, errorMessage, Modal, Notice } from './ui';
import { TagField } from './Tags';

export function BulkImport({ language: initialLanguage, languages, cards, onSaved, onClose, online }: {
  language: StudyLanguage; languages: StudyLanguage[]; cards: Card[]; onSaved: (count: number) => void; onClose: () => void; online: boolean;
}) {
  const [language, setLanguage] = useState(initialLanguage);
  const [existing, setExisting] = useState(cards.map((card) => card.sourceText));
  const [confirmLanguage, setConfirmLanguage] = useState(false);
  const [selectionOverrides, setSelectionOverrides] = useState<Record<number, boolean>>({});
  const [text, setText] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState(false);
  const chinese = language.code === 'zh';
  const languageMismatch = Boolean(rows && !chinese && looksLikeChinese(rows));
  const duplicates = rows ? duplicateRows(rows, existing) : new Set<number>();
  const selected = rows?.filter((row) => row.included) ?? [];
  const invalid = selected.some((row) => row.parseError || !row.sourceText.trim() || !row.translation.trim() || row.sourceText.length > 2000 || row.translation.length > 2000);

  function requestClose() {
    if (busy) return;
    if (text.trim() || tags.some((tag) => tag.trim())) setDiscard(true); else onClose();
  }

  async function parse() {
    setBusy(true); setError('');
    try {
      await requireConnection();
      const parsed = parseWordList(text);
      if (!parsed.length) { setError(l.importEmpty); return; }
      if (parsed.length > MAX_IMPORT_ROWS) { setError(l.importTooLarge); return; }
      const words = language.code === initialLanguage.code ? cards.map((card) => card.sourceText)
        : (await repository.getCards(language.code)).map((card) => card.sourceText);
      setExisting(words); setConfirmLanguage(false); setSelectionOverrides({});
      const repeated = duplicateRows(parsed, words);
      setRows(parsed.map((row, index) => ({ ...row, included: !repeated.has(index) })));
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  function update(index: number, changes: Partial<ImportRow>) {
    if (changes.included !== undefined && rows) {
      const line = rows[index].line;
      const included = changes.included;
      setSelectionOverrides((previous) => ({ ...previous, [line]: included }));
    }
    setRows((previous) => previous?.map((row, position) => position === index ? { ...row, ...changes } : row) ?? null);
  }

  async function changeLanguage(code: string) {
    const next = languages.find((value) => value.code === code);
    if (!next || next.code === language.code || busy) return;
    if (!rows) { setLanguage(next); setConfirmLanguage(false); return; }
    setBusy(true); setError('');
    try {
      const words = (await repository.getCards(code)).map((card) => card.sourceText);
      const candidates = rows.map((row) => ({ ...row, included: true }));
      const repeated = duplicateRows(candidates, words);
      setRows(candidates.map((row, index) => ({ ...row, included: selectionOverrides[row.line] ?? !repeated.has(index) })));
      setExisting(words); setLanguage(next); setConfirmLanguage(false);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!selected.length || invalid || (languageMismatch && !confirmLanguage)) return;
    setBusy(true); setError('');
    try {
      await repository.saveCards(selected.map((row) => ({ ...emptyDraft(language.code), sourceText: row.sourceText, reading: row.reading, translations: [row.translation], tags })), true);
      onSaved(selected.length);
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  return <>
    <Modal title={`${l.addList} · ${language.name}`} onClose={requestClose} wide={rows !== null} busy={busy}>
      <div className="modal-body form-fields">
        <label>{l.importLanguage}<select value={language.code} onChange={(event) => { void changeLanguage(event.target.value); }} disabled={busy}>{languages.map((value) => <option key={value.code} value={value.code}>{value.name}</option>)}</select></label>
        <TagField value={tags} onChange={setTags} disabled={busy} />
        {!rows ? <>
          <p>{l.importHelp}{chinese && <> {l.importChineseHelp}</>}</p>
          <label>{l.importLabel}<textarea className="import-text" autoFocus rows={10} maxLength={1_000_000} dir="auto" spellCheck={false} value={text} placeholder={chinese ? l.importChinesePlaceholder : l.importPlaceholder} onChange={(event) => setText(event.target.value)} disabled={busy} /></label>
          <small>{l.importPrivacy}</small>
        </> : <>
          <p>{l.importPreview}</p>
          {languageMismatch && <Notice><p>{l.importLanguageHint.replace('{language}', language.name)}</p>
            <label className="checkbox-label"><input type="checkbox" checked={confirmLanguage} onChange={(event) => setConfirmLanguage(event.target.checked)} disabled={busy} />{l.importKeepLanguage.replace('{language}', language.name)}</label>
          </Notice>}
          <div className="import-preview">
            {rows.map((row, index) => <div className={`import-row ${row.included ? '' : 'excluded'}`} key={row.line}>
              <label className="import-include"><input type="checkbox" checked={row.included} onChange={(event) => update(index, { included: event.target.checked })} disabled={busy} aria-label={`${l.include} ${index + 1}`} /></label>
              <div className="import-row-fields">
                <label>{chinese ? l.characters : l.source}<input value={row.sourceText} dir={language.direction} maxLength={2000} onChange={(event) => update(index, { sourceText: event.target.value, parseError: false })} disabled={busy} aria-label={`${l.source}, ${l.card.toLowerCase()} ${index + 1}`} /></label>
                <label>{chinese ? l.pinyin : l.reading}<input value={row.reading} maxLength={2000} onChange={(event) => update(index, { reading: event.target.value })} disabled={busy} aria-label={`${chinese ? l.pinyin : l.reading}, ${l.card.toLowerCase()} ${index + 1}`} /></label>
                <label>{l.translation}<input value={row.translation} maxLength={2000} onChange={(event) => update(index, { translation: event.target.value, parseError: false })} disabled={busy} aria-label={`${l.translation}, ${l.card.toLowerCase()} ${index + 1}`} /></label>
                {row.included && (row.parseError || !row.sourceText.trim() || !row.translation.trim()) && <p className="row-warning" role="status">{row.parseError ? l.importFormatError : l.importInvalid}</p>}
                {duplicates.has(index) && <p className="row-warning">{l.duplicate}</p>}
              </div>
            </div>)}
          </div>
          <p className="import-count" role="status">{l.importSelected.replace('{count}', String(selected.length))}{invalid && <> · {l.importFix}</>}</p>
        </>}
        {!online && <Notice>{l.offlineSave}</Notice>}
        {error && <Notice>{error}</Notice>}
      </div>
      <footer className="modal-actions">
        <button type="button" className="secondary" onClick={requestClose} disabled={busy}>{l.cancel}</button>
        {rows && <button type="button" className="secondary" onClick={() => { setRows(null); setError(''); }} disabled={busy}>{l.backToText}</button>}
        <button type="button" className="primary" onClick={() => { void (rows ? save() : parse()); }} disabled={busy || !online || Boolean(rows && (!selected.length || invalid || (languageMismatch && !confirmLanguage)))}>{busy ? l.saving : rows ? l.importSave.replace('{count}', String(selected.length)) : l.parse}</button>
      </footer>
    </Modal>
    {discard && <ConfirmDialog title={l.discardTitle} confirm={l.discard} cancel={l.keepEditing} onConfirm={onClose} onCancel={() => setDiscard(false)}><p>{l.discardHelp}</p></ConfirmDialog>}
  </>;
}
