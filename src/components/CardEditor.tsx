import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { CardDraft, StudyLanguage } from '../domain/models';
import { emptyDraft, validateDraft } from '../domain/card-draft';
import { PARTS_OF_SPEECH } from '../domain/parts-of-speech';
import { repository } from '../data/repository';
import { prepareImage } from '../platform/images';
import { libraryText as l } from '../i18n/library';
import { FEATURES } from '../features';
import { ConfirmDialog, errorMessage, Modal, Notice } from './ui';
import { TagField } from './Tags';

export function CardEditor({ initial, language, onSaved, onClose, online }: {
  initial: CardDraft; language: StudyLanguage; onSaved: (keepOpen: boolean) => void;
  onClose: () => void; online: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const [baseline, setBaseline] = useState(JSON.stringify(initial));
  const [busy, setBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const chinese = language.code === 'zh';
  const dirty = JSON.stringify(draft) !== baseline;

  useEffect(() => {
    if (saved && !busy) sourceRef.current?.focus();
  }, [saved, busy]);

  function update<K extends keyof CardDraft>(key: K, value: CardDraft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value })); setSaved(false);
  }

  function requestClose() {
    if (busy || imageBusy) return;
    if (dirty) setDiscard(true); else onClose();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateDraft(draft)) { setError(l.invalidCard); return; }
    const keepOpen = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('data-add-more') === 'true';
    setBusy(true); setError('');
    try {
      await repository.saveCards([draft]);
      if (keepOpen) {
        const next = emptyDraft(language.code);
        setDraft(next); setBaseline(JSON.stringify(next)); setSaved(true);
      }
      onSaved(keepOpen);
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  async function loadImage(file?: File) {
    if (!file) return;
    setImageBusy(true); setError('');
    try { update('imageData', await prepareImage(file)); }
    catch { setError(l.imageError); }
    finally { setImageBusy(false); }
  }

  return <>
    <Modal title={`${initial.id ? l.editCard : l.addCard} · ${language.name}`} onClose={requestClose} busy={busy || imageBusy}>
      <form onSubmit={(event) => { void save(event); }}>
        <div className="modal-body form-fields">
          <label>{chinese ? l.characters : l.source}<textarea ref={sourceRef} autoFocus required rows={2} maxLength={2000} value={draft.sourceText} dir={language.direction} lang={language.code.startsWith('custom-') ? undefined : language.code} onChange={(event) => update('sourceText', event.target.value)} disabled={busy} /></label>
          <label>{l.translation}<input required maxLength={2000} value={draft.translations[0] ?? ''} lang="ru" onChange={(event) => update('translations', [event.target.value, ...draft.translations.slice(1)])} disabled={busy} /></label>
          {chinese && <label>{l.pinyin}<input value={draft.reading} maxLength={2000} onChange={(event) => update('reading', event.target.value)} disabled={busy} /><small>{l.pinyinHelp}</small></label>}
          <TagField value={draft.tags} onChange={(value) => update('tags', value)} disabled={busy} />
          <details className="extra-fields"><summary>{l.extraFields}</summary><div className="form-fields">
            <fieldset className="parts-of-speech"><legend>{l.partOfSpeech}</legend><small>{l.partOfSpeechHelp}</small><div className="parts-of-speech-grid">
              {PARTS_OF_SPEECH.map((part) => <label key={part}><input type="checkbox" checked={draft.partsOfSpeech.includes(part)} disabled={busy} onChange={(event) => update('partsOfSpeech', event.target.checked ? [...draft.partsOfSpeech, part] : draft.partsOfSpeech.filter((value) => value !== part))} />{l.partsOfSpeech[part]}</label>)}
            </div></fieldset>
            <label>{l.translations}<textarea rows={2} maxLength={10000} value={draft.translations.slice(1).join('\n')} onChange={(event) => update('translations', [draft.translations[0] ?? '', ...event.target.value.split('\n')])} disabled={busy} /><small>{l.onePerLine}</small></label>
            {!chinese && <label>{l.reading}<input value={draft.reading} dir="auto" maxLength={2000} onChange={(event) => update('reading', event.target.value)} disabled={busy} /></label>}
            <label>{l.transcription}<input value={draft.transcription} maxLength={2000} onChange={(event) => update('transcription', event.target.value)} disabled={busy} /></label>
            <label>{l.alternatives}<textarea rows={2} dir={language.direction} value={draft.alternatives.join('\n')} maxLength={10000} onChange={(event) => update('alternatives', event.target.value.split('\n'))} disabled={busy} /><small>{l.onePerLine}</small></label>
            <label>{l.note}<textarea rows={3} maxLength={10000} value={draft.note} onChange={(event) => update('note', event.target.value)} disabled={busy} /></label>
            <label>{l.example}<textarea rows={2} dir={language.direction} maxLength={5000} value={draft.example} onChange={(event) => update('example', event.target.value)} disabled={busy} /></label>
            <label>{l.status}<select value={draft.status} onChange={(event) => update('status', event.target.value as CardDraft['status'])} disabled={busy}><option value="learning">{l.learning}</option><option value="known">{l.known}</option></select></label>
            {FEATURES.cardImages && <div className="image-field"><label htmlFor="card-image">{l.image}</label><input id="card-image" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || imageBusy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void loadImage(file); }} /><small>{l.imageHelp}</small>
              {draft.imageData && <div className="image-preview"><img src={draft.imageData} alt={draft.sourceText || l.image} /><button type="button" className="text-button" onClick={() => update('imageData', null)} disabled={busy || imageBusy}>{l.removeImage}</button></div>}
              {imageBusy && <p role="status">{l.imageProcessing}</p>}
            </div>}
          </div></details>
          {saved && <p className="success-message" role="status">{l.savedMore}</p>}
          {!online && <Notice>{l.offlineSave}</Notice>}
          {error && <Notice>{error}</Notice>}
        </div>
        <footer className="modal-actions"><button type="button" className="secondary" onClick={requestClose} disabled={busy || imageBusy}>{l.cancel}</button>{!initial.id && <button type="submit" data-add-more="true" className="secondary" disabled={busy || imageBusy || !online}>{l.saveMore}</button>}<button type="submit" className="primary" disabled={busy || imageBusy || !online}>{busy ? l.saving : l.save}</button></footer>
      </form>
    </Modal>
    {discard && <ConfirmDialog title={l.discardTitle} confirm={l.discard} cancel={l.keepEditing} onConfirm={onClose} onCancel={() => setDiscard(false)}><p>{l.discardHelp}</p></ConfirmDialog>}
  </>;
}
