import { useEffect, useId, useRef } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import type { StudyLanguage } from '../domain/models';
import { languageMarker } from '../domain/languages';
import { libraryText as l } from '../i18n/library';
import { ConflictError, DuplicateLanguageError } from '../data/repository';
import { OfflineError } from '../platform/network';

export function Icon({ name, ...props }: ComponentProps<'svg'> & { name: 'practice' | 'words' | 'settings' | 'arrow' | 'leaf' | 'close' }) {
  const paths: Record<typeof name, ReactNode> = {
    practice: <><path d="m9 5 10 7-10 7V5Z" /><path d="M4 5v14" /></>,
    words: <><path d="M4 5.5C7 4 9 4 12 6c3-2 5-2 8-.5V19c-3-1.5-5-1.5-8 .5C9 17.5 7 17.5 4 19V5.5Z" /><path d="M12 6v13.5" /></>,
    settings: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="3" /><circle cx="15" cy="17" r="3" /></>,
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    leaf: <><path d="M5 19C4 10 7 5 19 5c0 12-5 15-14 14Z" /><path d="m5 19 9-9" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>;
}

export function WordMark({ language }: { language: StudyLanguage }) {
  const marker = language.code === 'en' ? 'Aa' : languageMarker(language);
  return <div className="word-mark" aria-hidden="true"><span>{marker}</span><span>Я</span><i /></div>;
}

export function Notice({ children }: { children: ReactNode }) {
  return <p className="notice" role="alert">{children}</p>;
}

export function errorMessage(error: unknown): string {
  if (error instanceof OfflineError) return l.offlineSave;
  if (error instanceof ConflictError) return l.conflict;
  if (error instanceof DuplicateLanguageError) return l.duplicateLanguage;
  return l.saveError;
}

export function Modal({ title, children, onClose, wide = false, busy = false, closeOnBackdrop = false }: {
  title: string; children: ReactNode; onClose: () => void; wide?: boolean; busy?: boolean; closeOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const startedOnBackdrop = useRef(false);
  const titleId = useId();
  function isBackdrop(event: { target: EventTarget; currentTarget: HTMLDialogElement; clientX: number; clientY: number }) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return event.target === event.currentTarget && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom);
  }
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector<HTMLElement>('input:not([type="checkbox"]), textarea, select')?.focus();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className={`modal ${wide ? 'modal-wide' : ''}`} aria-labelledby={titleId}
    onPointerDown={(event) => { startedOnBackdrop.current = isBackdrop(event); }}
    onClick={(event) => {
      if (closeOnBackdrop && !busy && startedOnBackdrop.current && isBackdrop(event)) onClose();
      startedOnBackdrop.current = false;
    }}
    onCancel={(event) => { event.preventDefault(); event.stopPropagation(); if (!busy) onClose(); }}>
    <header className="modal-header"><h2 id={titleId}>{title}</h2><button type="button" className="icon-button" aria-label={l.close} disabled={busy} onClick={onClose}><Icon name="close" /></button></header>
    {children}
  </dialog>;
}

export function ConfirmDialog({ title, children, confirm, cancel = l.cancel, onConfirm, onCancel, busy = false, error = '', confirmDisabled = false }: {
  title: string; children: ReactNode; confirm: string; cancel?: string; onConfirm: () => void;
  onCancel: () => void; busy?: boolean; error?: string; confirmDisabled?: boolean;
}) {
  return <Modal title={title} onClose={onCancel} busy={busy}>
    <div className="modal-body">{children}{error && <Notice>{error}</Notice>}</div>
    <footer className="modal-actions"><button type="button" className="secondary" onClick={onCancel} disabled={busy} autoFocus>{cancel}</button><button type="button" className="danger" onClick={onConfirm} disabled={busy || confirmDisabled}>{confirm}</button></footer>
  </Modal>;
}
