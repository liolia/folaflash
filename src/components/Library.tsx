import { useCallback, useEffect, useState } from 'react';
import type { Card, CardDraft, CardStatus, StudyLanguage } from '../domain/models';
import { cardToDraft, emptyDraft } from '../domain/card-draft';
import { searchKey } from '../domain/search';
import { sortLibraryCards } from '../domain/library-sort';
import type { LibrarySort } from '../domain/library-sort';
import { isRecentlyAdded, RECENT_CARD_WINDOW_MS } from '../domain/card-recency';
import { canEnlargeWord } from '../domain/word-zoom';
import { FEATURES } from '../features';
import { repository } from '../data/repository';
import { libraryText as l } from '../i18n/library';
import { BulkImport } from './BulkImport';
import { CardEditor } from './CardEditor';
import { EnlargedWord } from './EnlargedWord';
import { ConfirmDialog, errorMessage, Notice, WordMark } from './ui';

export function Library({ language, languages, online, onChanged, addOnOpen = false, onAddOpened }: { language: StudyLanguage; languages: StudyLanguage[]; online: boolean; onChanged: () => Promise<void>; addOnOpen?: boolean; onAddOpened?: () => void }) {
  const [cards, setCards] = useState<Card[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | CardStatus>('all');
  const [sort, setSort] = useState<LibrarySort>('newest');
  const [now, setNow] = useState(Date.now);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState<CardDraft | null>(null);
  const [bulk, setBulk] = useState(false);
  const [deleting, setDeleting] = useState<Card | null>(null);
  const [enlarged, setEnlarged] = useState<Card | null>(null);

  useEffect(() => {
    if (addOnOpen && online) { setEditor(emptyDraft(language.code)); onAddOpened?.(); }
  }, [addOnOpen, online, language.code, onAddOpened]);

  const load = useCallback(async () => {
    setCards(await repository.getCards(language.code)); setLoading(false);
  }, [language.code]);

  useEffect(() => {
    let cancelled = false;
    void repository.getCards(language.code).then((values) => {
      if (!cancelled) { setCards(values); setLoading(false); }
    }).catch(() => { if (!cancelled) { setError(l.loadError); setLoading(false); } });
    return () => { cancelled = true; };
  }, [language.code]);

  useEffect(() => {
    let timer: number | undefined;
    function updateClock() {
      if (timer !== undefined) window.clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      // Refresh when the next card enters/leaves the window, not on every render.
      let nextChange = Infinity;
      for (const card of cards) {
        const created = Date.parse(card.createdAt);
        const change = created > current ? created : created + RECENT_CARD_WINDOW_MS;
        if (change > current) nextChange = Math.min(nextChange, change);
      }
      if (Number.isFinite(nextChange)) timer = window.setTimeout(updateClock, Math.min(nextChange - current, 2_147_483_647));
    }
    const onVisible = () => { if (document.visibilityState === 'visible') updateClock(); };
    updateClock();
    window.addEventListener('focus', updateClock);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener('focus', updateClock);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [cards]);

  async function changed() {
    try { await Promise.all([load(), onChanged()]); }
    catch { setError(l.loadError); }
  }

  async function edit(card: Card) {
    setBusy(true); setError('');
    try { setEditor({ ...cardToDraft(card), imageData: await repository.getImageData(card.id) }); }
    catch { setError(l.loadError); }
    finally { setBusy(false); }
  }

  async function toggleStatus(card: Card) {
    setBusy(true); setError(''); setNotice('');
    try { await repository.setCardStatus(card, card.status === 'known' ? 'learning' : 'known'); await changed(); }
    catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true); setError(''); setNotice('');
    try { await repository.deleteCard(deleting); setDeleting(null); setNotice(l.deleted); await changed(); }
    catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  const searched = searchKey(query);
  const visible = sortLibraryCards(cards.filter((card) => (filter === 'all' || card.status === filter) && (!searched || searchKey([card.sourceText, ...card.translations, card.transcription, ...card.forms.map((form) => form.text), card.note, card.example].filter(Boolean).join('\n')).includes(searched))), sort, language.code);
  const counts = { all: cards.length, learning: cards.filter((card) => card.status === 'learning').length, known: cards.filter((card) => card.status === 'known').length };

  return <>
    <header className="page-header library-header"><p className="eyebrow">{language.name} ↔ {l.nativeLanguage}</p><h1>{l.libraryTitle}</h1><p className="intro">{l.libraryDescription}</p><div className="library-actions"><button className="primary" onClick={() => { setNotice(''); setEditor(emptyDraft(language.code)); }} disabled={!online || busy}>{l.addCard}</button><button className="secondary" onClick={() => setBulk(true)} disabled={!online || busy || loading}>{l.addList}</button></div></header>
    {notice && <p className="success-message" role="status">{notice}</p>}
    {error && !deleting && <Notice>{error} <button className="text-button" onClick={() => { setError(''); void changed(); }}>{l.retry}</button></Notice>}
    <div className="library-toolbar"><label className="search-field"><span className="visually-hidden">{l.search}</span><input type="search" placeholder={l.search} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label className="library-sort">{l.sort}<select value={sort} onChange={(event) => setSort(event.target.value as LibrarySort)}><option value="newest">{l.sortNewest}</option><option value="source">{language.code === 'zh' ? l.sortPinyin : l.sortSource}</option><option value="translation">{l.sortTranslation}</option></select></label>
      <div className="library-filters" role="group" aria-label={l.status}>{(['all', 'learning', 'known'] as const).map((value) => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{l[value]} <span>{counts[value]}</span></button>)}</div></div>
    {loading ? <p role="status">{l.loading}</p> : !cards.length ? <section className="empty-library"><WordMark language={language} /><h2>{l.emptyTitle}</h2><p>{l.emptyHelp}</p></section> : !visible.length ? <section className="empty-library"><h2>{l.noMatches}</h2><p>{l.noMatchesHelp}</p></section> : <ul className="word-list">{visible.map((card) => {
      const recent = sort === 'newest' && isRecentlyAdded(card.createdAt, now);
      return <li className={`word-row${recent ? ' recently-added' : ''}`} key={card.id}>
      <div className="card-main card-with-zoom">
        <button type="button" className="card-edit-target" onClick={() => { void edit(card); }} disabled={busy || !online} aria-label={`${l.editCard}: ${card.sourceText}${recent ? `. ${l.recent}` : ''}`} />
        {recent && <span className="recent-label">{l.recent}</span>}
        <strong dir={language.direction}>{canEnlargeWord(card.sourceText)
          ? <button type="button" className="word-zoom-trigger" onClick={() => setEnlarged(card)} disabled={busy} aria-label={`${l.enlargeWord}: ${card.sourceText}`} title={l.enlargeWord} aria-haspopup="dialog">{card.sourceText}</button>
          : card.sourceText}</strong>
        {card.forms.some((form) => form.role === 'reading') && <span className="reading" dir="auto">{card.forms.find((form) => form.role === 'reading')?.text}</span>}
        <span className="translation">{card.translations.join(' / ')}</span>
        {FEATURES.cardImages && card.assets.some((asset) => asset.kind === 'image') && <small className="image-label">{l.hasImage}</small>}
      </div>
      <div className="card-actions"><span className={`status-pill ${card.status}`}>{l[card.status]}</span><button className="text-button" onClick={() => { void toggleStatus(card); }} disabled={!online || busy}>{card.status === 'known' ? l.markLearning : l.markKnown}</button><button className="delete-button" onClick={() => { setError(''); setDeleting(card); }} disabled={!online || busy} aria-label={`${l.delete}: ${card.sourceText}`}>{l.delete}</button></div>
    </li>; })}</ul>}
    {enlarged && <EnlargedWord card={enlarged} language={language} onClose={() => setEnlarged(null)} />}
    {editor && <CardEditor initial={editor} language={language} online={online} onClose={() => setEditor(null)} onSaved={(keepOpen) => { if (!keepOpen) { setEditor(null); setNotice(l.saved); } void changed(); }} />}
    {bulk && <BulkImport language={language} languages={languages} cards={cards} online={online} onClose={() => setBulk(false)} onSaved={(count) => { setBulk(false); setNotice(l.addedCount.replace('{count}', String(count))); void changed(); }} />}
    {deleting && <ConfirmDialog title={l.deleteTitle} confirm={l.delete} onConfirm={() => { void remove(); }} onCancel={() => { setDeleting(null); setError(''); }} busy={busy} error={error}><p><bdi>{deleting.sourceText}</bdi></p><p>{l.deleteHelp}</p></ConfirmDialog>}
  </>;
}
