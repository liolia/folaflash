import { useState } from 'react';
import type { FormEvent } from 'react';
import type { StudyLanguage } from '../domain/models';
import { LANGUAGE_CATALOG } from '../domain/languages';
import { repository } from '../data/repository';
import { libraryText as l } from '../i18n/library';
import { errorMessage, Modal, Notice } from './ui';

export function LanguageDialog({ languages, onAdded, onClose, online }: {
  languages: StudyLanguage[]; onAdded: () => void; onClose: () => void; online: boolean;
}) {
  const [selection, setSelection] = useState('');
  const [name, setName] = useState('');
  const [direction, setDirection] = useState<'ltr' | 'rtl'>('ltr');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const options = LANGUAGE_CATALOG.filter((option) => !languages.some((language) => language.code === option.code));

  function select(code: string) {
    setSelection(code);
    const language = options.find((option) => option.code === code);
    setName(language?.name ?? ''); setDirection(language?.direction ?? 'ltr'); setError('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await repository.addLanguage({ code: selection === 'custom' ? `custom-${crypto.randomUUID()}` : selection, name, direction });
      onAdded();
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  return <Modal title={l.addLanguage} onClose={onClose} busy={busy}>
    <form onSubmit={(event) => { void submit(event); }}>
      <div className="modal-body form-fields">
        <label>{l.languageChoice}<select required autoFocus value={selection} onChange={(event) => select(event.target.value)} disabled={busy}><option value="" disabled>{l.chooseLanguage}</option>{options.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}<option value="custom">{l.otherLanguage}</option></select></label>
        {selection === 'custom' && <label>{l.languageName}<input required value={name} maxLength={80} onChange={(event) => setName(event.target.value)} disabled={busy} /></label>}
        {selection && <label>{l.writingDirection}<select value={direction} onChange={(event) => setDirection(event.target.value as 'ltr' | 'rtl')} disabled={busy}><option value="ltr">{l.leftToRight}</option><option value="rtl">{l.rightToLeft}</option></select></label>}
        {error && <Notice>{error}</Notice>}
      </div>
      <footer className="modal-actions"><button type="button" className="secondary" onClick={onClose} disabled={busy}>{l.cancel}</button><button type="submit" className="primary" disabled={busy || !online || !selection || !name.trim()}>{busy ? l.saving : l.add}</button></footer>
    </form>
  </Modal>;
}
