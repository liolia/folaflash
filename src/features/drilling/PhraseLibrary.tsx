import { useEffect, useState } from 'react';
import type { StudyLanguage } from '../../domain/models';
import type { Phrase, PhraseDraft } from './models';
import { emptyPhrase, filterPhrases } from './domain';
import { phraseRepository } from './repository';
import { searchKey } from '../../domain/search';
import { PhraseFilters } from './PhraseFilters';
import { PhraseEditor } from './PhraseEditor';
import { PhraseImport } from './PhraseImport';
import { ConfirmDialog, Notice, errorMessage } from '../../components/ui';
import { libraryText as l } from '../../i18n/library';
import { d } from './text';

export function PhraseLibrary({ language, online, addOnOpen = false, onAddOpened }: { language: StudyLanguage; online: boolean; addOnOpen?: boolean; onAddOpened?: () => void }) {
  const [phrases, setPhrases] = useState<Phrase[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [topic, setTopic] = useState(''), [grammar, setGrammar] = useState(''), [query, setQuery] = useState('');
  const [editor, setEditor] = useState<PhraseDraft | null>(null), [bulk, setBulk] = useState(false);
  const [deleting, setDeleting] = useState<Phrase | null>(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  useEffect(() => {
    let cancelled = false;
    void phraseRepository.list(language.code).then((items) => { if (!cancelled) { setPhrases(items); setLoading(false); } })
      .catch(() => { if (!cancelled) { setError(d.loadError); setLoading(false); } });
    return () => { cancelled = true; };
  }, [language.code]);
  useEffect(() => { if (addOnOpen && online) { setEditor(emptyPhrase(language.code)); onAddOpened?.(); } }, [addOnOpen, online, language.code, onAddOpened]);
  async function reload(message: string) {
    setNotice(message);
    try { setPhrases(await phraseRepository.list(language.code)); }
    catch { setError(d.loadError); }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(true); setError('');
    try { await phraseRepository.remove(deleting); setDeleting(null); await reload(d.removed); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  const searched = searchKey(query);
  const visible = filterPhrases(phrases, topic, grammar).filter((phrase) => !searched || searchKey([phrase.text, phrase.translation, phrase.reading, phrase.topic, phrase.grammar, phrase.note].join('\n')).includes(searched));
  return <>
    <header className="page-header library-header"><p className="eyebrow">{language.name} · {d.speaking}</p><h1>{d.library}</h1><p className="intro">{d.libraryHelp}</p>
      <div className="library-actions"><button className="primary" disabled={!online || busy} onClick={() => setEditor(emptyPhrase(language.code))}>{d.add}</button><button className="secondary" disabled={!online || busy || loading} onClick={() => setBulk(true)}>{d.batch}</button></div></header>
    <div className="library-toolbar"><label className="search-field"><span className="visually-hidden">{d.search}</span><input type="search" value={query} placeholder={d.search} onChange={(event) => setQuery(event.target.value)} /></label>
      <PhraseFilters phrases={phrases} topic={topic} grammar={grammar} onTopic={setTopic} onGrammar={setGrammar} />
    </div>
    {notice && <p className="success-message" role="status">{notice}</p>}
    {error && !deleting && <Notice>{error} <button className="text-button" onClick={() => { setError(''); void reload(''); }}>{l.retry}</button></Notice>}
    {loading ? <p role="status">{l.loading}</p> : !phrases.length ? <section className="empty-library"><h2>{d.empty}</h2><p>{d.emptyHelp}</p></section>
      : !visible.length ? <section className="empty-library"><h2>{d.noMatches}</h2><p>{d.noMatchesHelp}</p></section>
      : <ul className="word-list">{visible.map((phrase) => <li className="word-row" key={phrase.id}>
        <button className="card-main" disabled={!online || busy} aria-label={`${d.edit}: ${phrase.text}`} onClick={() => setEditor({ ...phrase })}>
          <strong dir={language.direction}>{phrase.text}</strong>{phrase.reading && <span className="reading">{phrase.reading}</span>}{phrase.translation && <span className="translation">{phrase.translation}</span>}
          <span className="phrase-badges">{phrase.topic && <small>{phrase.topic}</small>}{phrase.grammar && <small>{phrase.grammar}</small>}</span>
        </button><button className="delete-button" aria-label={`${d.remove}: ${phrase.text}`} disabled={!online || busy} onClick={() => { setError(''); setDeleting(phrase); }}>{d.remove}</button>
      </li>)}</ul>}
    {editor && <PhraseEditor initial={editor} language={language} online={online} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); void reload(d.saved); }} />}
    {bulk && <PhraseImport language={language} phrases={phrases} online={online} onClose={() => setBulk(false)} onSaved={(count) => { setBulk(false); void reload(d.batchSaved.replace('{count}', String(count))); }} />}
    {deleting && <ConfirmDialog title={d.removeTitle} confirm={d.remove} busy={busy} error={error} onConfirm={() => { void remove(); }} onCancel={() => { setDeleting(null); setError(''); }}><p>{deleting.text}</p><p>{d.removeHelp}</p></ConfirmDialog>}
  </>;
}
