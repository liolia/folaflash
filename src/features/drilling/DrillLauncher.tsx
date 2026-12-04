import { useEffect, useState } from 'react';
import type { StudyLanguage } from '../../domain/models';
import type { DrillDisplay, DrillSession, Phrase } from './models';
import { filterPhrases, selectDrillPhrases } from './domain';
import { drillRepository, phraseRepository } from './repository';
import { PhraseFilters } from './PhraseFilters';
import { Modal, Notice } from '../../components/ui';
import { d } from './text';
import { TagFilter } from '../../components/Tags';

export function DrillLauncher({ language, session, online, wordActive, onStarted, onAdd, onWords, onBusyChange }: {
  language: StudyLanguage; session: DrillSession | null; online: boolean; wordActive: boolean; onStarted: (session: DrillSession) => void;
  onAdd: () => void; onWords: () => void; onBusyChange: (value: boolean) => void;
}) {
  const [phrases, setPhrases] = useState<Phrase[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [topic, setTopic] = useState(''), [grammar, setGrammar] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  useEffect(() => { setTags([]); }, [language.code]);
  const [size, setSize] = useState(5), [display, setDisplay] = useState<DrillDisplay>('single');
  const [busy, setBusy] = useState(false), [empty, setEmpty] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const active = session?.state === 'active';
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError('');
    void phraseRepository.list(language.code).then((items) => { if (!cancelled) { setPhrases(items); setLoading(false); } })
      .catch(() => { if (!cancelled) { setError(d.loadError); setLoading(false); } });
    return () => { cancelled = true; };
  }, [language.code, loadAttempt]);
  const eligible = filterPhrases(phrases, topic, grammar, tags);
  async function start() {
    setBusy(true); onBusyChange(true); setError('');
    try {
      if (active) { await drillRepository.open(); return; }
      if (!phrases.length) { setEmpty(true); return; }
      if (!eligible.length) return;
      const latest = await phraseRepository.list(language.code);
      const selected = selectDrillPhrases(filterPhrases(latest, topic, grammar, tags), size);
      if (!selected.length) { setPhrases(latest); return; }
      const created = await drillRepository.start(language.code, selected.map((phrase) => phrase.id), display);
      onStarted(created); await drillRepository.open();
    } catch { setError(d.startError); }
    finally { setBusy(false); onBusyChange(false); }
  }
  return <>
    <header className="page-header"><p className="eyebrow">{language.name} · {d.speaking}</p><h1>{d.title}</h1><p className="intro">{d.intro}</p></header>
    <section className="drill-setup settings-card">
      {active ? <><h2>{d.active}</h2><p>{session.languageName} · {d.activeHelp}</p><button className="primary" onClick={() => { void start(); }} disabled={busy}>{d.resume}</button></>
        : wordActive ? <><p>{d.wordActive}</p><button className="secondary" onClick={onWords}>{d.goWords}</button></> : <>
          <PhraseFilters phrases={phrases} topic={topic} grammar={grammar} onTopic={setTopic} onGrammar={setGrammar} disabled={busy} />
          <TagFilter items={phrases} selected={tags} onChange={setTags} disabled={busy} />
          <div className="phrase-filters"><label>{d.size}<select value={size} onChange={(event) => setSize(Number(event.target.value))} disabled={busy}><option value={5}>5</option><option value={10}>10</option></select></label>
            <label>{d.display}<select value={display} onChange={(event) => setDisplay(event.target.value as DrillDisplay)} disabled={busy}><option value="single">{d.single}</option><option value="all">{d.all}</option></select></label></div>
          <p>{d.sessionHelp}</p><button className="primary" disabled={busy || loading || Boolean(phrases.length && !eligible.length)} onClick={() => { void start(); }}>{busy ? d.starting : d.start}</button>
          {!loading && phrases.length > 0 && !eligible.length && <p role="status">{d.noMatchesHelp}</p>}
        </>}
    </section>
    {session && !active && <div className="summary-compact"><h2>{session.state === 'completed' ? d.result : d.interrupted}</h2><p>{session.languageName} · {d.resultHelp.replace('{count}', String(session.phrases.length))}</p></div>}
    <p className="helper-text">{d.offline}</p>{error && <Notice>{error} {error === d.loadError && <button className="text-button" onClick={() => setLoadAttempt((value) => value + 1)}>{d.retry}</button>}</Notice>}
    {empty && <Modal title={d.empty} onClose={() => setEmpty(false)}><div className="modal-body"><p>{d.emptyHelp}</p>{!online && <p>{d.addOffline}</p>}</div><footer className="modal-actions"><button className="secondary" onClick={() => setEmpty(false)}>{d.close}</button><button className="primary" disabled={!online} onClick={() => { setEmpty(false); onAdd(); }}>{d.add}</button></footer></Modal>}
  </>;
}
