import { useCallback, useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { repository } from './data/repository';
import type { LibrarySummary, Preferences, SessionView, StudyLanguage } from './domain/models';
import { practiceRepository } from './data/practice-repository';
import { languageMarker } from './domain/languages';
import { ru as t } from './i18n/ru';
import { libraryText as l } from './i18n/library';
import { ConfirmDialog, errorMessage, Icon, Notice } from './components/ui';
import { Library } from './components/Library';
import { LanguageDialog } from './components/LanguageDialog';
import { ConnectionBanner, useConnection } from './components/connection';
import { PracticeLauncher } from './components/PracticeLauncher';
import { PracticeWindow } from './components/PracticeWindow';
import { SessionSummary } from './components/SessionSummary';
import { practiceText as p } from './i18n/practice';
import { FEATURES } from './features';
import { getStorageDirectory, isDesktop, isPracticeWindow, isDrillingWindow } from './platform/desktop';
import { drillRepository } from './features/drilling/repository';
import type { DrillSession } from './features/drilling/models';
import { DrillLauncher } from './features/drilling/DrillLauncher';
import { DrillWindow } from './features/drilling/DrillWindow';
import { PhraseLibrary } from './features/drilling/PhraseLibrary';
import { d } from './features/drilling/text';

type Page = 'practice' | 'words' | 'settings';
interface Snapshot {
  languages: StudyLanguage[];
  summaries: Record<string, LibrarySummary>;
  preferences: Preferences;
  directory: string;
  session: SessionView | null;
  drill: DrillSession | null;
}

function newestDrill(previous: DrillSession | null | undefined, next: DrillSession | null): DrillSession | null {
  if (!previous) return next;
  if (!next || (previous.id === next.id && previous.state !== 'active' && next.state === 'active') || previous.createdAt > next.createdAt) return previous;
  return next;
}

function newestSession(previous: SessionView | null | undefined, next: SessionView | null): SessionView | null {
  if (!previous) return next;
  if (!next) return previous;
  if (previous.id === next.id && (previous.answeredCount > next.answeredCount || (previous.state !== 'active' && next.state === 'active'))) return previous;
  if (previous.id !== next.id && previous.createdAt > next.createdAt) return previous;
  return next;
}

function LanguageSwitcher({ language, languages, disabled, canAdd, onChange, onAdd, onDelete }: {
  language: StudyLanguage; languages: StudyLanguage[]; disabled: boolean; canAdd: boolean;
  onChange: (code: string) => void; onAdd: () => void; onDelete: () => void;
}) {
  return <div className="language-context">
    <span className="language-label" id="study-language-label">{t.studyLanguage}</span>
    {languages.length <= 3 ? <div className="language-switcher" role="group" aria-labelledby="study-language-label">
      {languages.map((option) => <button key={option.code} type="button" className="language-option" aria-pressed={language.code === option.code} disabled={disabled} onClick={() => { if (option.code !== language.code) onChange(option.code); }}><span className="language-marker" aria-hidden="true">{languageMarker(option)}</span>{option.name}</button>)}
    </div> : <select className="language-select" aria-labelledby="study-language-label" value={language.code} onChange={(event) => onChange(event.target.value)} disabled={disabled}>{languages.map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}</select>}
    <button type="button" className="text-button add-language" onClick={onAdd} disabled={!canAdd || disabled}>＋ {l.addLanguage}</button>
    <button type="button" className="delete-button" onClick={onDelete} disabled={!canAdd || disabled} aria-label={`${l.deleteLanguage}: ${language.name}`}>{l.deleteLanguage}</button>
  </div>;
}

function DatabaseBoundary({ retry }: { retry: () => void }) {
  return <main className="standalone-state"><Icon name="leaf" /><h1>{t.databaseError}</h1><p>{t.databaseErrorDescription}</p><button className="primary" onClick={retry}>{t.retry}</button></main>;
}

function MainWindow({ snapshot, refresh, onSession, onDrill }: { snapshot: Snapshot; refresh: () => Promise<void>; onSession: (session: SessionView) => void; onDrill: (session: DrillSession) => void }) {
  const [page, setPage] = useState<Page>('practice');
  const [mode, setMode] = useState<'vocabulary' | 'speaking'>('vocabulary');
  const [addingPhrase, setAddingPhrase] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [opening, setOpening] = useState(false);
  const [addingLanguage, setAddingLanguage] = useState(false);
  const [addingFirstCard, setAddingFirstCard] = useState(false);
  const [deletingLanguage, setDeletingLanguage] = useState<StudyLanguage | null>(null);
  const connection = useConnection();
  const online = connection.status === 'online';
  const { preferences, summaries, languages } = snapshot;
  const language = languages.find((option) => option.code === preferences.activeLanguage) ?? languages[0];
  const summary = summaries[language?.code ?? ''];

  useEffect(() => {
    const onFocus = () => { void refresh().catch(() => setError(t.saveError)); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;
    void listen('practice-error', () => { if (!disposed) setError(p.interruptError); }).then((unlisten) => {
      if (disposed) unlisten(); else stop = unlisten;
    }).catch(() => { if (!disposed) setError(p.loadError); });
    return () => { disposed = true; stop?.(); };
  }, []);

  useEffect(() => {
    let disposed = false; let stop: (() => void) | undefined;
    void listen('drilling-error', () => { if (!disposed) setError(d.saveError); }).then((unlisten) => {
      if (disposed) unlisten(); else stop = unlisten;
    }).catch(() => { if (!disposed) setError(d.loadError); });
    return () => { disposed = true; stop?.(); };
  }, []);

  async function updatePreference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setSaving(true); setSaved(false); setError('');
    try { await repository.setPreference(key, value); await refresh(); setSaved(true); }
    catch { setError(key === 'activeLanguage' ? t.languageSaveError : t.saveError); }
    finally { setSaving(false); }
  }

  async function removeLanguage() {
    if (!deletingLanguage) return;
    setSaving(true); setError('');
    try { await repository.deleteLanguage(deletingLanguage.code); setDeletingLanguage(null); await refresh(); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setSaving(false); }
  }

  if (!language) return <main className="standalone-state"><Icon name="leaf" /><h1>{l.noLanguages}</h1><p>{l.noLanguagesHelp}</p>
    <ConnectionBanner status={connection.status} onRetry={() => { void connection.refresh(); }} />
    <button className="primary" onClick={() => setAddingLanguage(true)} disabled={!online}>{l.addLanguage}</button>
    {error && <Notice>{error}</Notice>}
    {addingLanguage && <LanguageDialog languages={languages} online={online} onClose={() => setAddingLanguage(false)} onAdded={() => { setAddingLanguage(false); void refresh().catch(() => setError(t.saveError)); }} />}
  </main>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon"><Icon name="leaf" /></div><div><strong>{t.appName}</strong><span>{t.appTagline}</span></div></div>
      <nav aria-label={t.navigation}>{(['practice', 'words', 'settings'] as const).map((item) => <button key={item} className={`nav-item ${page === item ? 'active' : ''}`} aria-current={page === item ? 'page' : undefined} onClick={() => { setPage(item); setError(''); setSaved(false); }}><Icon name={item} />{mode === 'speaking' && item !== 'settings' ? item === 'practice' ? d.practice : d.library : t[item]}</button>)}</nav>
      <div className="sidebar-footer"><span className="status-dot" />{t.savedOnDevice}</div>
    </aside>
    <main className="main-content" id="main-content">
      {page !== 'settings' && <>
        <LanguageSwitcher language={language} languages={languages} disabled={saving || opening} canAdd={online} onChange={(code) => { void updatePreference('activeLanguage', code); }} onAdd={() => setAddingLanguage(true)} onDelete={() => { setError(''); setDeletingLanguage(language); }} />
        <div className="study-modes" role="group" aria-label={d.mode}>{(['vocabulary', 'speaking'] as const).map((value) => <button key={value} disabled={opening} aria-pressed={mode === value} onClick={() => { setMode(value); setPage('practice'); }}>{d[value]}</button>)}</div>
        <ConnectionBanner status={connection.status} onRetry={() => { void connection.refresh(); }} />
      </>}
      {mode === 'vocabulary' && page === 'practice' && <>
        <header className="page-header"><p className="eyebrow">{t.today}</p><h1 className="hero-heading">{t.headline}</h1><p className="intro">{t.introduction}</p></header>
        {snapshot.drill?.state === 'active' ? <section className="settings-card"><p>{d.drillActive}</p><button className="primary" onClick={() => { setMode('speaking'); }}>{d.goDrill}</button></section>
          : <PracticeLauncher key={language.code} language={language} preferences={preferences} session={snapshot.session} online={online} onStarted={onSession} onOpenWords={() => setPage('words')} onAddCard={() => { setAddingFirstCard(true); setPage('words'); }} onBusyChange={setOpening} />}
        <p className="helper-text">{t.separateWindow}</p>
        {snapshot.session && snapshot.session.state !== 'active' && <SessionSummary session={snapshot.session} compact />}
        <section className="library-preview"><div><h2>{summary.total ? l.practiceHasWords : l.emptyTitle}</h2><p>{summary.total ? l.practiceHasWordsHelp : l.practiceEmptyHelp}</p><button className="text-button" onClick={() => setPage('words')}>{t.goToWords}<Icon name="arrow" /></button></div><span className="count-badge" aria-label={`${language.name}. ${t.libraryCount}: ${summary.total}`}>{summary.total}</span></section>
        <div className="quiet-note"><Icon name="leaf" /><span>{t.offlineAvailable}</span></div>
      </>}
      {mode === 'vocabulary' && page === 'words' && <Library key={language.code} language={language} languages={languages} online={online} onChanged={refresh} addOnOpen={addingFirstCard} onAddOpened={() => setAddingFirstCard(false)} />}
      {mode === 'speaking' && page === 'practice' && <DrillLauncher key={language.code} language={language} online={online} session={snapshot.drill} wordActive={snapshot.session?.state === 'active'} onStarted={onDrill}
        onAdd={() => { setAddingPhrase(true); setPage('words'); }} onWords={() => { setMode('vocabulary'); setPage('practice'); }} onBusyChange={setOpening} />}
      {mode === 'speaking' && page === 'words' && <PhraseLibrary key={language.code} language={language} online={online} addOnOpen={addingPhrase} onAddOpened={() => setAddingPhrase(false)} />}
      {page === 'settings' && <>
        <header className="page-header"><p className="eyebrow">{t.appTagline}</p><h1>{t.settings}</h1><p className="intro">{t.settingsDescription}</p></header>
        <section className="settings-card" aria-labelledby="cards-settings"><h2 id="cards-settings">{t.appearance}</h2>
          {FEATURES.cardImages && <label className="setting-row"><span><strong>{t.showImages}</strong><small>{t.showImagesDescription}</small></span><input type="checkbox" role="switch" checked={preferences.showImages} disabled={saving} onChange={(event) => { void updatePreference('showImages', event.target.checked); }} /></label>}
          <div className="setting-row select-row"><label htmlFor="chinese-prompt"><strong>{t.chineseDisplay}</strong><small id="chinese-prompt-help">{t.chineseDisplayDescription}</small></label><select id="chinese-prompt" aria-describedby="chinese-prompt-help" value={preferences.chinesePrompt} disabled={saving} onChange={(event) => { void updatePreference('chinesePrompt', event.target.value as Preferences['chinesePrompt']); }}><option value="pinyin">{t.pinyin}</option><option value="characters">{t.characters}</option><option value="both">{t.both}</option></select></div>
        </section>
        <p className="save-status" role="status">{saved ? t.preferencesSaved : '\u00a0'}</p>
        <section className="settings-card storage-card"><Icon name="leaf" /><h2>{t.storage}</h2><p>{t.storageDescription}</p><details><summary>{t.databaseLocation}</summary><code>{snapshot.directory}</code></details></section>
      </>}
      {error && <Notice>{error}</Notice>}
    </main>
    {addingLanguage && <LanguageDialog languages={languages} online={online} onClose={() => setAddingLanguage(false)} onAdded={() => { setAddingLanguage(false); void refresh().catch(() => setError(t.saveError)); }} />}
    {deletingLanguage && <ConfirmDialog title={l.deleteLanguageTitle} confirm={l.deleteLanguage} busy={saving} error={error}
      onConfirm={() => { void removeLanguage(); }} onCancel={() => { setDeletingLanguage(null); setError(''); }}>
      <p>{l.deleteLanguageHelp.replace('{language}', deletingLanguage.name).replace('{count}', String(summaries[deletingLanguage.code]?.total ?? 0))}</p>
      <p>{d.languageDelete}</p>
    </ConfirmDialog>}
  </div>;
}

export function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState(false);
  const refresh = useCallback(async () => {
    const [languages, preferences, directory, session, drill] = await Promise.all([repository.getLanguages(), repository.getPreferences(), getStorageDirectory(), practiceRepository.latest(), drillRepository.latest()]);
    const pairs = await Promise.all(languages.map(async (language) => [language.code, await repository.getSummary(language.code)] as const));
    setSnapshot((previous) => ({ languages, preferences, directory, session: newestSession(previous?.session, session), drill: newestDrill(previous?.drill, drill), summaries: Object.fromEntries(pairs) }));
  }, []);
  const onDrill = useCallback((drill: DrillSession) => {
    setSnapshot((previous) => previous ? { ...previous, drill: newestDrill(previous.drill, drill) } : previous);
  }, []);
  const onSession = useCallback((session: SessionView) => {
    setSnapshot((previous) => previous ? { ...previous, session: newestSession(previous.session, session) } : previous);
  }, []);
  const load = useCallback(() => { setError(false); void refresh().catch(() => setError(true)); }, [refresh]);
  useEffect(() => { if (isDesktop) load(); }, [load]);
  useEffect(() => {
    if (!isDesktop) return;
    let disposed = false;
    const stops: Array<() => void> = [];
    for (const event of ['preferences-changed', 'practice-updated', 'drilling-updated']) {
      void listen(event, () => { if (!disposed) void refresh().catch(() => setError(true)); })
        .then((stop) => { if (disposed) stop(); else stops.push(stop); })
        .catch(() => { if (!disposed) setError(true); });
    }
    return () => { disposed = true; stops.forEach((stop) => stop()); };
  }, [refresh]);
  if (!isDesktop) return <main className="standalone-state"><Icon name="leaf" /><h1>{t.browserTitle}</h1><p>{t.browserDescription}</p></main>;
  if (error) return <DatabaseBoundary retry={load} />;
  if (!snapshot) return <main className="standalone-state" role="status"><div className="loading-mark"><Icon name="leaf" /></div><p>{t.loading}</p></main>;
  return isPracticeWindow ? <PracticeWindow session={snapshot.session} onSession={onSession} /> : isDrillingWindow ? <DrillWindow session={snapshot.drill} /> : <MainWindow snapshot={snapshot} refresh={refresh} onSession={onSession} onDrill={onDrill} />;
}
