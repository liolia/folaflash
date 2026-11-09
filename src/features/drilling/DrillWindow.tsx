import { useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import type { DrillDisplay, DrillSession, Phrase } from './models';
import { drillRepository } from './repository';
import { setPracticePinned } from '../../platform/desktop';
import { Icon, Notice } from '../../components/ui';
import { practiceText as p } from '../../i18n/practice';
import { d } from './text';

function PhraseContent({ phrase, direction }: { phrase: Phrase; direction: 'ltr' | 'rtl' }) {
  return <><h2 className="drill-phrase" dir={direction}>{phrase.text}</h2>
    <div className="phrase-badges">{phrase.topic && <small>{phrase.topic}</small>}{phrase.grammar && <small>{phrase.grammar}</small>}</div>
    {(phrase.reading || phrase.translation || phrase.note) && <details className="drill-hints"><summary>{d.hints}</summary>
      {phrase.reading && <p>{phrase.reading}</p>}{phrase.translation && <p>{phrase.translation}</p>}{phrase.note && <p>{phrase.note}</p>}
    </details>}</>;
}
export function DrillWindow({ session }: { session: DrillSession | null }) {
  const [index, setIndex] = useState(0), [display, setDisplay] = useState<DrillDisplay>(session?.display ?? 'single');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [pinned, setPinned] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const active = session?.state === 'active';
  // A new, shorter set can arrive before the effect resets the previous position.
  const position = Math.min(index, Math.max(0, (session?.phrases.length ?? 1) - 1));
  useEffect(() => { setIndex(0); setDisplay(session?.display ?? 'single'); setError(''); }, [session?.id, session?.display]);
  useEffect(() => { if (body.current) body.current.scrollTop = 0; }, [index, display]);
  useEffect(() => {
    let disposed = false; let stop: (() => void) | undefined;
    void listen('drilling-error', () => { if (!disposed) setError(d.saveError); }).then((unlisten) => { if (disposed) unlisten(); else stop = unlisten; })
      .catch(() => { if (!disposed) setError(d.loadError); });
    return () => { disposed = true; stop?.(); };
  }, []);
  async function finish(completed: boolean) {
    if (busy) return;
    setBusy(true); setError('');
    try { await drillRepository.finish(completed, session?.id); }
    catch { setError(d.saveError); }
    finally { setBusy(false); }
  }
  async function pin() {
    try { await setPracticePinned(!pinned); setPinned(!pinned); }
    catch { setError(p.pinError); }
  }
  return <main className="mini-window practice-widget drill-widget">
    <header className="mini-header widget-header"><span><Icon name="leaf" />{d.speaking}</span><button className="icon-button" disabled={busy} aria-label={active ? d.interrupt : d.close} onClick={() => { void finish(false); }}><Icon name="close" /></button></header>
    <div className="practice-body" ref={body}>
      {active && session ? <><div className="exercise-progress"><span>{session.languageName}</span><span>{session.phrases.length} {d.phrasesInSet}</span></div>
        <div className="drill-display" role="group" aria-label={d.display}><button aria-pressed={display === 'single'} onClick={() => setDisplay('single')}>{d.single}</button><button aria-pressed={display === 'all'} onClick={() => setDisplay('all')}>{d.all}</button></div>
        <p className="drill-instruction">{display === 'single' ? d.speakHelp : d.allHelp}</p>
        {display === 'single' ? <section aria-label={d.progress.replace('{current}', String(position + 1)).replace('{total}', String(session.phrases.length))}>
          <p className="eyebrow">{d.progress.replace('{current}', String(position + 1)).replace('{total}', String(session.phrases.length))}</p>
          <PhraseContent key={session.phrases[position].id} phrase={session.phrases[position]} direction={session.writingDirection} />
        </section> : <ol className="drill-phrase-list">{session.phrases.map((phrase) => <li key={phrase.id}><PhraseContent phrase={phrase} direction={session.writingDirection} /></li>)}</ol>}
      </> : <div className="widget-result"><h1>{session ? session.state === 'completed' ? d.result : d.interrupted : d.noSession}</h1>
        {session && <p>{d.resultHelp.replace('{count}', String(session.phrases.length))}</p>}<button className="primary" onClick={() => { void finish(false); }} disabled={busy}>{d.close}</button></div>}
      {error && <Notice>{error}</Notice>}
    </div>
    {active && session && <div className="drill-controls">{display === 'single' && <div className="drill-navigation"><button className="secondary" disabled={position === 0 || busy} onClick={() => setIndex(position - 1)}>{d.previous}</button>
      <button className="primary" disabled={busy} onClick={() => setIndex((position + 1) % session.phrases.length)}>{position === session.phrases.length - 1 ? d.repeat : d.next}</button></div>}
      <button className="text-button" disabled={busy} onClick={() => { void finish(true); }}>{d.finish}</button></div>}
    <footer className="widget-footer"><label className="checkbox-label"><input type="checkbox" checked={pinned} onChange={() => { void pin(); }} />{p.pinned}</label>{active && <button className="text-button" disabled={busy} onClick={() => { void finish(false); }}>{d.interrupt}</button>}</footer>
  </main>;
}
