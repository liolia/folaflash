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
import { TagBadges, TagDialog, TagFilter } from '../../components/Tags';
import { tagText } from '../../i18n/tags';

export function PhraseLibrary({ language, online, addOnOpen = false, onAddOpened }: { language: StudyLanguage; online: boolean; addOnOpen?: boolean; onAddOpened?: () => void }) {
  const [phrases, setPhrases] = useState<Phrase[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [topic, setTopic] = useState(''), [grammar, setGrammar] = useState(''), [query, setQuery] = useState('');
  const [editor, setEditor] = useState<PhraseDraft | null>(null), [bulk, setBulk] = useState(false);
  const [deleting, setDeleting] = useState<Phrase | null>(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  const [tags, setTags] = useState<string[]>([]), [selecting, setSelecting] = useState(false), [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [tagging, setTagging] = useState<{ phrases: Phrase[]; hidden: number } | null>(null);
  useEffect(() => { setTags([]); setSelecting(false); setSelectedIds(new Set()); setTagging(null); }, [language.code]);
  useEffect(() => { const ids = new Set(phrases.map((phrase) => phrase.id)); setSelectedIds((previous) => [...previous].every((id) => ids.has(id)) ? previous : new Set([...previous].filter((id) => ids.has(id)))); }, [phrases]);
  function toggle(id: string) { setSelectedIds((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; }); }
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
  const visible = filterPhrases(phrases, topic, grammar, tags).filter((phrase) => !searched || searchKey([phrase.text, phrase.translation, phrase.reading, phrase.topic, phrase.grammar, phrase.note, ...(phrase.tags ?? [])].join('\n')).includes(searched));
  const selected = phrases.filter((phrase) => selectedIds.has(phrase.id));
  const visibleIds = new Set(visible.map((phrase) => phrase.id));
  const hidden = selected.filter((phrase) => !visibleIds.has(phrase.id)).length;
  const allFound = Boolean(visible.length && visible.every((phrase) => selectedIds.has(phrase.id)));
  return <>
    <header className="page-header library-header"><p className="eyebrow">{language.name} · {d.speaking}</p><h1>{d.library}</h1><p className="intro">{d.libraryHelp}</p>
      <div className="library-actions"><button className="primary" disabled={!online || busy} onClick={() => setEditor(emptyPhrase(language.code))}>{d.add}</button><button className="secondary" disabled={!online || busy || loading} onClick={() => setBulk(true)}>{d.batch}</button>
        {!selecting && <button className="secondary" disabled={busy || loading || !phrases.length} onClick={() => setSelecting(true)}>{tagText.selectPhrases}</button>}</div></header>
    <div className="library-toolbar"><label className="search-field"><span className="visually-hidden">{d.search}</span><input type="search" value={query} placeholder={d.search} onChange={(event) => setQuery(event.target.value)} /></label>
      <PhraseFilters phrases={phrases} topic={topic} grammar={grammar} onTopic={setTopic} onGrammar={setGrammar} />
    </div>
    <TagFilter items={phrases} selected={tags} onChange={setTags} disabled={busy} />
    {selecting && <section className="selection-toolbar" aria-label={tagText.selection}><div className="selection-heading"><p role="status">{tagText.selected.replace('{count}', String(selected.length))}{hidden > 0 && <small>{tagText.hidden.replace('{count}', String(hidden))}</small>}</p><button className="secondary" onClick={() => { setSelecting(false); setSelectedIds(new Set()); }}>{l.finishSelection}</button></div>
      <div className="selection-actions"><label className="selection-all"><input type="checkbox" checked={allFound} ref={(input) => { if (input) input.indeterminate = !allFound && visible.some((phrase) => selectedIds.has(phrase.id)); }} disabled={!visible.length} onChange={(event) => {
        const checked = event.target.checked; setSelectedIds((previous) => { const next = new Set(previous); for (const phrase of visible) { if (checked) next.add(phrase.id); else next.delete(phrase.id); } return next; });
      }} />{l.selectFound.replace('{count}', String(visible.length))}</label><button className="text-button" disabled={!selected.length} onClick={() => setSelectedIds(new Set())}>{l.clearSelection}</button><button className="secondary" disabled={!online || !selected.length} onClick={() => { setError(''); setTagging({ phrases: selected, hidden }); }}>{tagText.edit}</button></div>
    </section>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {error && !deleting && <Notice>{error} <button className="text-button" onClick={() => { setError(''); void reload(''); }}>{l.retry}</button></Notice>}
    {loading ? <p role="status">{l.loading}</p> : !phrases.length ? <section className="empty-library"><h2>{d.empty}</h2><p>{d.emptyHelp}</p></section>
      : !visible.length ? <section className="empty-library"><h2>{d.noMatches}</h2><p>{d.noMatchesHelp}</p></section>
      : <ul className="word-list">{visible.map((phrase) => <li className={`word-row${selecting ? ' selectable-card' : ''}${selecting && selectedIds.has(phrase.id) ? ' is-selected' : ''}`} key={phrase.id}>
        {selecting && <label className="card-select-control"><input type="checkbox" checked={selectedIds.has(phrase.id)} aria-label={`${tagText.selectPhrase}: ${phrase.text}`} onChange={() => toggle(phrase.id)} /></label>}
        <button className="card-main" disabled={busy || (!selecting && !online)} aria-label={`${selecting ? tagText.selectPhrase : d.edit}: ${phrase.text}`} aria-pressed={selecting ? selectedIds.has(phrase.id) : undefined} onClick={() => { if (selecting) toggle(phrase.id); else setEditor({ ...phrase }); }}>
          <strong dir={language.direction}>{phrase.text}</strong>{phrase.reading && <span className="reading">{phrase.reading}</span>}{phrase.translation && <span className="translation">{phrase.translation}</span>}
          <span className="phrase-badges">{phrase.topic && <small>{phrase.topic}</small>}{phrase.grammar && <small>{phrase.grammar}</small>}</span>
          <TagBadges tags={phrase.tags} />
        </button>{!selecting && <button className="delete-button" aria-label={`${d.remove}: ${phrase.text}`} disabled={!online || busy} onClick={() => { setError(''); setDeleting(phrase); }}>{d.remove}</button>}
      </li>)}</ul>}
    {editor && <PhraseEditor initial={editor} language={language} online={online} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); void reload(d.saved); }} />}
    {bulk && <PhraseImport language={language} phrases={phrases} online={online} onClose={() => setBulk(false)} onSaved={(count) => { setBulk(false); void reload(d.batchSaved.replace('{count}', String(count))); }} />}
    {tagging && <TagDialog count={tagging.phrases.length} hidden={tagging.hidden} online={online} onClose={() => { setTagging(null); void reload(''); }}
      onSave={async (values, operation) => { await phraseRepository.updateTags(tagging.phrases, values, operation); setTagging(null); await reload(tagText.saved); }} />}
    {deleting && <ConfirmDialog title={d.removeTitle} confirm={d.remove} busy={busy} error={error} onConfirm={() => { void remove(); }} onCancel={() => { setDeleting(null); setError(''); }}><p>{deleting.text}</p><p>{d.removeHelp}</p></ConfirmDialog>}
  </>;
}
