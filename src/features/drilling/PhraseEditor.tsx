import { useState } from 'react';
import type { FormEvent } from 'react';
import type { StudyLanguage } from '../../domain/models';
import type { PhraseDraft } from './models';
import { validPhrase } from './domain';
import { phraseRepository } from './repository';
import { PhraseTags } from './PhraseFilters';
import { ConfirmDialog, Modal, Notice, errorMessage } from '../../components/ui';
import { libraryText as l } from '../../i18n/library';
import { d } from './text';
import { TagField } from '../../components/Tags';

export function PhraseEditor({ initial, language, online, onClose, onSaved }: {
  initial: PhraseDraft; language: StudyLanguage; online: boolean; onClose: () => void; onSaved: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [discard, setDiscard] = useState(false);
  function update<K extends keyof PhraseDraft>(key: K, value: PhraseDraft[K]) { setDraft((previous) => ({ ...previous, [key]: value })); }
  function close() { if (JSON.stringify(draft) !== JSON.stringify(initial)) setDiscard(true); else onClose(); }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!validPhrase(draft)) { setError(d.invalid); return; }
    setBusy(true); setError('');
    try { await phraseRepository.save([draft]); onSaved(); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  return <><Modal title={`${initial.id ? d.edit : d.add} · ${language.name}`} onClose={close} busy={busy}>
    <form onSubmit={(event) => { void save(event); }}>
      <div className="modal-body form-fields">
        <label>{d.phrase}<textarea required rows={3} maxLength={2000} value={draft.text} dir={language.direction} autoFocus disabled={busy} onChange={(event) => update('text', event.target.value)} /></label>
        <PhraseTags topic={draft.topic} grammar={draft.grammar} disabled={busy} onTopic={(value) => update('topic', value)} onGrammar={(value) => update('grammar', value)} />
        <TagField value={draft.tags} onChange={(value) => update('tags', value)} disabled={busy} />
        <details><summary>{d.extra}</summary><div className="form-fields">
          <label>{d.translation}<textarea rows={2} maxLength={2000} value={draft.translation} disabled={busy} onChange={(event) => update('translation', event.target.value)} /></label>
          <label>{d.reading}<input maxLength={2000} value={draft.reading} disabled={busy} onChange={(event) => update('reading', event.target.value)} /></label>
          <label>{d.note}<textarea rows={2} maxLength={5000} value={draft.note} disabled={busy} onChange={(event) => update('note', event.target.value)} /></label>
        </div></details>
        {!online && <Notice>{l.offlineSave}</Notice>}{error && <Notice>{error}</Notice>}
      </div>
      <footer className="modal-actions"><button type="button" className="secondary" onClick={close} disabled={busy}>{l.cancel}</button><button className="primary" type="submit" disabled={busy || !online}>{busy ? l.saving : l.save}</button></footer>
    </form>
  </Modal>{discard && <ConfirmDialog title={l.discardTitle} confirm={l.discard} cancel={l.keepEditing} onConfirm={onClose} onCancel={() => setDiscard(false)}><p>{l.discardHelp}</p></ConfirmDialog>}</>;
}
