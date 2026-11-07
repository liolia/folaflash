import { useCallback, useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import type { PracticeItem, SessionView } from '../domain/models';
import { answerMatches } from '../domain/answer-checker';
import { practiceRepository } from '../data/practice-repository';
import { repository } from '../data/repository';
import { closePracticeWindow, setPracticePinned } from '../platform/desktop';
import { practiceText as p } from '../i18n/practice';
import { ru as t } from '../i18n/ru';
import { Icon, Notice } from './ui';
import { SessionSummary } from './SessionSummary';
import { FEATURES } from '../features';

const CORRECT_FEEDBACK_MS = 1200;
interface Feedback { item: PracticeItem; outcome: 'correct' | 'skipped'; position: number }

export function PracticeWindow({ session, onSession }: { session: SessionView | null; onSession: (session: SessionView) => void }) {
  const [response, setResponse] = useState('');
  const [wrong, setWrong] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pending, setPending] = useState<Omit<Feedback, 'outcome'> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const composing = useRef(false);
  const processing = useRef(false);
  const active = session?.state === 'active';
  const item = feedback?.item ?? pending?.item ?? (active ? session.items[session.answeredCount] : undefined);

  const next = useCallback(() => { setFeedback(null); setResponse(''); setWrong(false); setError(''); }, []);

  useEffect(() => { next(); }, [session?.id, next]);
  useEffect(() => {
    if (!feedback && active) input.current?.focus();
    else if (feedback) nextButton.current?.focus();
  }, [feedback, active, session?.answeredCount]);
  useEffect(() => {
    if (feedback?.outcome !== 'correct') return;
    const timer = window.setTimeout(next, CORRECT_FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [feedback, next]);
  useEffect(() => {
    if (session?.state === 'interrupted') next();
  }, [session?.state, next]);
  useEffect(() => {
    let cancelled = false;
    setImage(null); setImageError(false);
    if (FEATURES.cardImages && item?.hasImage && session?.options.showImages) {
      void repository.getImageData(item.cardId).then((data) => { if (!cancelled) setImage(data); })
        .catch(() => { if (!cancelled) setImageError(true); });
    }
    return () => { cancelled = true; };
  }, [item?.cardId, item?.hasImage, session?.options.showImages]);
  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen('practice-error', () => { if (!disposed) setError(p.interruptError); }).then((unlisten) => {
      if (disposed) unlisten(); else stop = unlisten;
    }).catch(() => { if (!disposed) setError(p.loadError); });
    return () => { disposed = true; stop?.(); };
  }, []);

  async function record(outcome: 'correct' | 'skipped') {
    if (!session || !item || !active || feedback || processing.current) return;
    processing.current = true; setBusy(true); setError('');
    const answeredItem = item;
    const position = session.answeredCount + 1;
    setPending({ item: answeredItem, position });
    try {
      const updated = await practiceRepository.answer(session.id, item.cardId, outcome);
      setFeedback({ item: answeredItem, outcome, position });
      onSession(updated); setWrong(false);
    } catch { setError(p.saveError); }
    finally { processing.current = false; setBusy(false); setPending(null); }
  }

  function check() {
    if (!item || !response.trim() || busy || feedback) return;
    if (answerMatches(response, item.acceptedAnswers)) void record('correct');
    else setWrong(true);
  }

  async function close() {
    try { await closePracticeWindow(); next(); }
    catch { setError(p.interruptError); }
  }

  async function togglePin() {
    try { await setPracticePinned(!pinned); setPinned(!pinned); }
    catch { setError(p.pinError); }
  }

  const options = session?.options;
  return <main className="mini-window practice-widget">
    <header className="mini-header widget-header"><span><Icon name="leaf" />{t.appName}</span><button className="icon-button" onClick={() => { void close(); }} aria-label={active ? p.interrupt : p.close}><Icon name="close" /></button></header>
    <div className="practice-body">
      {session && (item || feedback) ? <>
        <div className="exercise-progress"><span>{options?.languageName}</span><span>{p.progress.replace('{current}', String(feedback?.position ?? pending?.position ?? session.answeredCount + 1)).replace('{total}', String(session.plannedCount))}</span></div>
        <progress className="session-progress" value={session.answeredCount} max={session.plannedCount} aria-label={p.answered.replace('{count}', String(session.answeredCount)).replace('{total}', String(session.plannedCount))} />
        <p className="exercise-instruction">{options?.direction === 'to-native' ? p.promptNative : p.promptForeign.replace('{language}', options?.languageName ?? '')}</p>
        {image && <img className="practice-image" src={image} alt={p.imageAlt} />}
        {imageError && <p className="image-error">{p.imageError}</p>}
        <h1 className="exercise-prompt" dir={options?.direction === 'to-native' ? options.writingDirection : 'ltr'}>{item?.prompt}</h1>
        {feedback ? <section className={`answer-feedback ${feedback.outcome}`} aria-live="polite">
          <h2><span aria-hidden="true">{feedback.outcome === 'correct' ? '✓' : '↻'}</span> {feedback.outcome === 'correct' ? p.correct : p.skipped}</h2>
          <p className="answer-label">{p.correctAnswer}</p>
          <p className="answer-source" dir={options?.writingDirection}>{feedback.item.sourceText}</p>
          {feedback.item.reading && <p className="answer-reading">{feedback.item.reading}</p>}
          <p className="answer-translation">{feedback.item.translations.join(' / ')}</p>
          <button className="primary next-question" ref={nextButton} onClick={next}>{p.next}</button>
        </section> : <div className="exercise-answer">
          <label htmlFor="practice-answer">{p.answer}</label>
          <input id="practice-answer" ref={input} value={response} autoComplete="off" autoCapitalize="none" spellCheck={false}
            dir={options?.direction === 'to-foreign' ? options.writingDirection : 'ltr'} disabled={busy}
            onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
            onChange={(event) => { setResponse(event.target.value); setWrong(false); }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229 && !composing.current) { event.preventDefault(); check(); }
            }} />
          {options?.language === 'zh' && options.direction === 'to-foreign' && <small>{p.pinyinHint}</small>}
          {wrong && <div className="wrong-answer" role="status"><strong>{p.mismatch}</strong><p>{p.retryHelp}</p></div>}
          <div className="exercise-actions"><button className="primary" onClick={check} disabled={busy || !response.trim()}>{p.check}</button><button className="text-button skip-question" onClick={() => { void record('skipped'); }} disabled={busy}>{p.skip}</button></div>
        </div>}
      </> : session && session.state !== 'active' ? <div className="widget-result"><SessionSummary session={session} /><p>{p.anotherHelp}</p><button className="primary" onClick={() => { void close(); }}>{p.close}</button></div>
        : <div className="widget-result"><h1>{p.noSession}</h1><p>{p.noSessionHelp}</p><button className="primary" onClick={() => { void close(); }}>{p.close}</button></div>}
      {error && <Notice>{error}</Notice>}
    </div>
    <footer className="widget-footer"><label className="checkbox-label"><input type="checkbox" checked={pinned} onChange={() => { void togglePin(); }} />{p.pinned}</label>{active && <button className="text-button" onClick={() => { void close(); }}>{p.interrupt}</button>}</footer>
  </main>;
}
