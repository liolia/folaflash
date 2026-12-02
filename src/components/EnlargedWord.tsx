import type { Card, StudyLanguage } from '../domain/models';
import { libraryText as l } from '../i18n/library';
import { Modal } from './ui';

export function EnlargedWord({ card, language, onClose }: { card: Card; language: StudyLanguage; onClose: () => void }) {
  const reading = card.forms.find((form) => form.role === 'reading')?.text;
  return <Modal title={l.enlargedWord} onClose={onClose} wide closeOnBackdrop>
    <div className="modal-body enlarged-word-body">
      <p className="enlarged-word-text" dir={language.direction} lang={language.code.startsWith('custom-') ? undefined : language.code}>{card.sourceText}</p>
      {reading && <p className="enlarged-word-reading" dir="auto">{reading}</p>}
      <p className="enlarged-word-translation">{card.translations.join(' / ')}</p>
    </div>
  </Modal>;
}
