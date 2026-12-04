import { useCallback, useEffect, useState } from 'react';
import type { Card, CardDraft, CardStatus, StudyLanguage } from '../domain/models';
import { cardToDraft, emptyDraft } from '../domain/card-draft';
import { searchKey } from '../domain/search';
import { sortLibraryCards } from '../domain/library-sort';
import type { LibrarySort } from '../domain/library-sort';
import { isRecentlyAdded, RECENT_CARD_WINDOW_MS } from '../domain/card-recency';
import { canEnlargeWord } from '../domain/word-zoom';
import { FEATURES } from '../features';
import { ConflictError, repository } from '../data/repository';
import { libraryText as l } from '../i18n/library';
import { BulkImport } from './BulkImport';
import { CardEditor } from './CardEditor';
import { EnlargedWord } from './EnlargedWord';
import { CardSelection } from './CardSelection';
import { CardPrintPreview } from '../features/printing/CardPrintPreview';
import { WorksheetPreview } from '../features/printing/WorksheetPreview';
import { ConfirmDialog, errorMessage, Notice, WordMark } from './ui';
import { TagBadges, TagDialog, TagFilter } from './Tags';
import { hasTags } from '../domain/tags';
import { tagText } from '../i18n/tags';

export function Library({ language, languages, online, onChanged, addOnOpen = false, onAddOpened }: { language: StudyLanguage; languages: StudyLanguage[]; online: boolean; onChanged: () => Promise<void>; addOnOpen?: boolean; onAddOpened?: () => void }) {
  const [cards, setCards] = useState<Card[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | CardStatus>('all');
  const [sort, setSort] = useState<LibrarySort>('newest');
  const [tags, setTags] = useState<string[]>([]);
  const [tagging, setTagging] = useState<{ cards: Card[]; hidden: number } | null>(null);
  const [now, setNow] = useState(Date.now);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState<CardDraft | null>(null);
  const [bulk, setBulk] = useState(false);
  const [deleting, setDeleting] = useState<Card | null>(null);
  const [enlarged, setEnlarged] = useState<Card | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [deletingSelection, setDeletingSelection] = useState<Card[] | null>(null);
  const [printingCards, setPrintingCards] = useState<{ cards: Card[]; hidden: number; kind: 'cards' | 'worksheets' } | null>(null);

  useEffect(() => { setSelecting(false); setSelectedIds(new Set()); setDeletingSelection(null); setPrintingCards(null); setTagging(null); setTags([]); }, [language.code]);
  useEffect(() => {
    const available = new Set(cards.map((card) => card.id));
    setSelectedIds((previous) => [...previous].every((id) => available.has(id)) ? previous : new Set([...previous].filter((id) => available.has(id))));
  }, [cards]);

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

  function toggleSelected(id: string) {
    setSelectedIds((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  async function removeSelected() {
    if (!deletingSelection?.length || busy || !online) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await repository.deleteCards(deletingSelection);
      setNotice(l.deletedSelected.replace('{count}', String(deletingSelection.length)));
      setDeletingSelection(null); setSelectedIds(new Set()); setSelecting(false);
      await changed();
    } catch (reason) {
      if (reason instanceof ConflictError) {
        setDeletingSelection(null); setError(l.selectionChanged);
        try { await load(); } catch { setError(l.loadError); }
      } else setError(errorMessage(reason));
    } finally { setBusy(false); }
  }

  const searched = searchKey(query);
  const visible = sortLibraryCards(cards.filter((card) => hasTags(card, tags) && (filter === 'all' || card.status === filter) && (!searched || searchKey([card.sourceText, ...card.translations, card.transcription, ...card.forms.map((form) => form.text), card.note, card.example, ...(card.tags ?? [])].filter(Boolean).join('\n')).includes(searched))), sort, language.code);
  const counts = { all: cards.length, learning: cards.filter((card) => card.status === 'learning').length, known: cards.filter((card) => card.status === 'known').length };
  const selected = cards.filter((card) => selectedIds.has(card.id));
  const visibleIds = new Set(visible.map((card) => card.id));
  const hidden = selected.filter((card) => !visibleIds.has(card.id)).length;
  const confirmationHidden = deletingSelection?.filter((card) => !visibleIds.has(card.id)).length ?? 0;

  return <>
    <header className="page-header library-header"><p className="eyebrow">{language.name} ↔ {l.nativeLanguage}</p><h1>{l.libraryTitle}</h1><p className="intro">{l.libraryDescription}</p><div className="library-actions"><button className="primary" onClick={() => { setNotice(''); setEditor(emptyDraft(language.code)); }} disabled={!online || busy}>{l.addCard}</button><button className="secondary" onClick={() => setBulk(true)} disabled={!online || busy || loading}>{l.addList}</button>
      {!selecting && <button className="secondary" disabled={busy || loading || !cards.length} onClick={() => { setSelecting(true); setError(''); setNotice(''); }}>{l.selectCards}</button>}
    </div></header>
    {notice && <p className="success-message" role="status">{notice}</p>}
    {error && !deleting && !deletingSelection && <Notice>{error} <button className="text-button" onClick={() => { setError(''); void changed(); }}>{l.retry}</button></Notice>}
    <div className="library-toolbar"><label className="search-field"><span className="visually-hidden">{l.search}</span><input type="search" placeholder={l.search} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label className="library-sort">{l.sort}<select value={sort} onChange={(event) => setSort(event.target.value as LibrarySort)}><option value="newest">{l.sortNewest}</option><option value="source">{language.code === 'zh' ? l.sortPinyin : l.sortSource}</option><option value="translation">{l.sortTranslation}</option></select></label>
      <div className="library-filters" role="group" aria-label={l.status}>{(['all', 'learning', 'known'] as const).map((value) => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{l[value]} <span>{counts[value]}</span></button>)}</div></div>
    <TagFilter items={cards} selected={tags} onChange={setTags} disabled={busy} />
    {selecting && <CardSelection count={selected.length} hidden={hidden} found={visible.length} allFound={visible.length > 0 && visible.every((card) => selectedIds.has(card.id))} someFound={visible.some((card) => selectedIds.has(card.id))}
      chinese={language.code === 'zh'} online={online} busy={busy} onToggleFound={(checked) => setSelectedIds((previous) => {
        const next = new Set(previous); for (const card of visible) { if (checked) next.add(card.id); else next.delete(card.id); } return next;
      })} onClear={() => setSelectedIds(new Set())} onDone={() => { setSelecting(false); setSelectedIds(new Set()); setError(''); }}
      onDelete={() => { setError(''); setDeletingSelection(selected); }} onPrint={() => setPrintingCards({ cards: sortLibraryCards(selected, sort, language.code), hidden, kind: 'cards' })}
      onWorksheets={() => setPrintingCards({ cards: sortLibraryCards(selected, sort, language.code), hidden, kind: 'worksheets' })} onTags={() => { setError(''); setTagging({ cards: selected, hidden }); }} />}
    {loading ? <p role="status">{l.loading}</p> : !cards.length ? <section className="empty-library"><WordMark language={language} /><h2>{l.emptyTitle}</h2><p>{l.emptyHelp}</p></section> : !visible.length ? <section className="empty-library"><h2>{l.noMatches}</h2><p>{l.noMatchesHelp}</p></section> : <ul className="word-list">{visible.map((card) => {
      const recent = sort === 'newest' && isRecentlyAdded(card.createdAt, now);
      const checked = selecting && selectedIds.has(card.id);
      return <li className={`word-row${recent ? ' recently-added' : ''}${checked ? ' is-selected' : ''}${selecting ? ' selectable-card' : ''}`} key={card.id}>
      {selecting && <label className="card-select-control"><input type="checkbox" checked={checked} disabled={busy} aria-label={`${l.selectCard}: ${card.sourceText}`} onChange={() => toggleSelected(card.id)} /></label>}
      <div className="card-main card-with-zoom">
        <button type="button" className="card-edit-target" onClick={() => { if (selecting) toggleSelected(card.id); else void edit(card); }} disabled={busy || (!selecting && !online)} tabIndex={selecting ? -1 : 0} aria-pressed={selecting ? checked : undefined}
          aria-label={selecting ? `${checked ? l.deselectCard : l.selectCard}: ${card.sourceText}` : `${l.editCard}: ${card.sourceText}${recent ? `. ${l.recent}` : ''}`} />
        {recent && <span className="recent-label">{l.recent}</span>}
        <strong dir={language.direction}>{canEnlargeWord(card.sourceText)
          ? <button type="button" className="word-zoom-trigger" onClick={() => setEnlarged(card)} disabled={busy} aria-label={`${l.enlargeWord}: ${card.sourceText}`} title={l.enlargeWord} aria-haspopup="dialog">{card.sourceText}</button>
          : card.sourceText}</strong>
        {card.forms.some((form) => form.role === 'reading') && <span className="reading" dir="auto">{card.forms.find((form) => form.role === 'reading')?.text}</span>}
        <span className="translation">{card.translations.join(' / ')}</span>
        <TagBadges tags={card.tags} />
        {FEATURES.cardImages && card.assets.some((asset) => asset.kind === 'image') && <small className="image-label">{l.hasImage}</small>}
      </div>
      <div className="card-actions"><span className={`status-pill ${card.status}`}>{l[card.status]}</span>{!selecting && <><button className="text-button" onClick={() => { void toggleStatus(card); }} disabled={!online || busy}>{card.status === 'known' ? l.markLearning : l.markKnown}</button><button className="delete-button" onClick={() => { setError(''); setDeleting(card); }} disabled={!online || busy} aria-label={`${l.delete}: ${card.sourceText}`}>{l.delete}</button></>}</div>
    </li>; })}</ul>}
    {enlarged && <EnlargedWord card={enlarged} language={language} onClose={() => setEnlarged(null)} />}
    {tagging && <TagDialog count={tagging.cards.length} hidden={tagging.hidden} online={online} onClose={() => { setTagging(null); void load().catch(() => setError(l.loadError)); }}
      onSave={async (values, operation) => { await repository.updateTags(tagging.cards, values, operation); setTagging(null); setNotice(tagText.saved); await changed(); }} />}
    {printingCards && (printingCards.kind === 'worksheets'
      ? <WorksheetPreview cards={printingCards.cards} hiddenCount={printingCards.hidden} onClose={() => setPrintingCards(null)} />
      : <CardPrintPreview cards={printingCards.cards} language={language} hiddenCount={printingCards.hidden} onClose={() => setPrintingCards(null)} />)}
    {editor && <CardEditor initial={editor} language={language} online={online} onClose={() => setEditor(null)} onSaved={(keepOpen) => { if (!keepOpen) { setEditor(null); setNotice(l.saved); } void changed(); }} />}
    {bulk && <BulkImport language={language} languages={languages} cards={cards} online={online} onClose={() => setBulk(false)} onSaved={(count) => { setBulk(false); setNotice(l.addedCount.replace('{count}', String(count))); void changed(); }} />}
    {deleting && <ConfirmDialog title={l.deleteTitle} confirm={l.delete} onConfirm={() => { void remove(); }} onCancel={() => { setDeleting(null); setError(''); }} busy={busy} error={error}><p><bdi>{deleting.sourceText}</bdi></p><p>{l.deleteHelp}</p></ConfirmDialog>}
    {deletingSelection && <ConfirmDialog title={l.deleteSelectedTitle} confirm={l.deleteSelectedConfirm.replace('{count}', String(deletingSelection.length))} onConfirm={() => { void removeSelected(); }}
      onCancel={() => { setDeletingSelection(null); setError(''); }} busy={busy} confirmDisabled={!online} error={error}>
      <p>{l.deleteSelectedHelp.replace('{count}', String(deletingSelection.length))}</p>
      {confirmationHidden > 0 && <p>{l.selectedHidden.replace('{count}', String(confirmationHidden))}</p>}
      {!online && <p>{l.offlineSave}</p>}
    </ConfirmDialog>}
  </>;
}
