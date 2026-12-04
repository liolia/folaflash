import { useState } from 'react';
import type { StudyLanguage } from '../../domain/models';
import type { Phrase } from './models';
import { emptyPhrase, parsePhrases, validPhrase } from './domain';
import { phraseRepository } from './repository';
import { wordKey } from '../../domain/import';
import { PhraseTags } from './PhraseFilters';
import { ConfirmDialog, Modal, Notice, errorMessage } from '../../components/ui';
import { libraryText as l } from '../../i18n/library';
import { d } from './text';
import { TagField } from '../../components/Tags';

export function PhraseImport({ language, phrases, online, onClose, onSaved }: {
  language: StudyLanguage; phrases: Phrase[]; online: boolean; onClose: () => void; onSaved: (count: number) => void;
}) {
  const [text, setText] = useState(''), [topic, setTopic] = useState(''), [grammar, setGrammar] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [rows, setRows] = useState<Array<{ text: string; included: boolean }> | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [discard, setDiscard] = useState(false);
  const selected = rows?.filter((row) => row.included) ?? [];
  const drafts = selected.map((row) => ({ ...emptyPhrase(language.code), text: row.text, topic, grammar, tags }));
  const invalid = drafts.some((draft) => !validPhrase(draft));
  const seen = new Set(phrases.map((phrase) => wordKey(phrase.text)));
  const duplicates = new Set<number>();
  rows?.forEach((row, index) => { if (seen.has(wordKey(row.text))) duplicates.add(index); if (row.included) seen.add(wordKey(row.text)); });
  function close() { if (text.trim() || topic.trim() || grammar.trim() || tags.some((tag) => tag.trim())) setDiscard(true); else onClose(); }
  function parse() {
    const values = parsePhrases(text);
    if (!values.length || values.length > 500) { setError(d.batchLimit); return; }
    const existing = new Set(phrases.map((phrase) => wordKey(phrase.text)));
    setRows(values.map((value) => { const included = !existing.has(wordKey(value)); existing.add(wordKey(value)); return { text: value, included }; }));
    setError('');
  }
  function update(index: number, changes: { text?: string; included?: boolean }) { setRows((previous) => previous?.map((row, position) => position === index ? { ...row, ...changes } : row) ?? null); }
  async function save() {
    if (!drafts.length || invalid) return;
    setBusy(true); setError('');
    try { await phraseRepository.save(drafts); onSaved(drafts.length); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  return <><Modal title={`${d.batch} · ${language.name}`} onClose={close} busy={busy} wide={rows !== null}>
    <div className="modal-body form-fields"><p>{d.batchHelp}</p>
      <PhraseTags topic={topic} grammar={grammar} disabled={busy} onTopic={setTopic} onGrammar={setGrammar} />
      <TagField value={tags} onChange={setTags} disabled={busy} />
      {!rows ? <label>{d.batchInput}<textarea rows={9} maxLength={1_000_000} value={text} dir={language.direction} disabled={busy} onChange={(event) => setText(event.target.value)} /></label>
        : <><div className="phrase-import-rows">{rows.map((row, index) => <div className={`phrase-import-row ${row.included ? '' : 'excluded'}`} key={index}>
          <input type="checkbox" checked={row.included} disabled={busy} aria-label={`${d.include} ${index + 1}`} onChange={(event) => update(index, { included: event.target.checked })} />
          <div><label><span className="visually-hidden">{d.phrase} {index + 1}</span><textarea rows={2} value={row.text} dir={language.direction} maxLength={2000} disabled={busy} onChange={(event) => update(index, { text: event.target.value })} /></label>
            {duplicates.has(index) && <small>{d.duplicate}</small>}{row.included && (!row.text.trim() || row.text.length > 2000) && <small className="row-warning">{d.invalid}</small>}
          </div></div>)}</div><p role="status">{d.count.replace('{count}', String(selected.length))}</p></>}
      {!online && <Notice>{l.offlineSave}</Notice>}{error && <Notice>{error}</Notice>}
    </div><footer className="modal-actions"><button className="secondary" onClick={close} disabled={busy}>{l.cancel}</button>{rows && <button className="secondary" onClick={() => setRows(null)} disabled={busy}>{d.back}</button>}
      <button className="primary" onClick={() => { if (rows) void save(); else parse(); }} disabled={busy || !online || Boolean(rows && (!selected.length || invalid))}>{busy ? l.saving : rows ? d.saveBatch.replace('{count}', String(selected.length)) : d.preview}</button></footer>
  </Modal>{discard && <ConfirmDialog title={l.discardTitle} confirm={l.discard} cancel={l.keepEditing} onConfirm={onClose} onCancel={() => setDiscard(false)}><p>{l.discardHelp}</p></ConfirmDialog>}</>;
}
