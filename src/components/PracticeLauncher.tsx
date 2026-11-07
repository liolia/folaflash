import { useState } from 'react';
import type { Direction, Preferences, SessionView, StudyLanguage } from '../domain/models';
import { repository } from '../data/repository';
import { practiceRepository } from '../data/practice-repository';
import { makePracticeItem } from '../domain/practice-items';
import { selectPracticeCards } from '../domain/scheduler';
import { closePracticeWindow, openPracticeWindow } from '../platform/desktop';
import { practiceText as p } from '../i18n/practice';
import { FEATURES } from '../features';
import { Modal, Notice, WordMark } from './ui';

export function PracticeLauncher({ language, preferences, session, online, onStarted, onOpenWords, onAddCard, onBusyChange }: {
  language: StudyLanguage; preferences: Preferences; session: SessionView | null;
  online: boolean; onStarted: (session: SessionView) => void; onOpenWords: () => void; onAddCard: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [direction, setDirection] = useState<Direction>('to-native');
  const [chinesePrompt, setChinesePrompt] = useState(preferences.chinesePrompt);
  const [showImages, setShowImages] = useState(preferences.showImages);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [empty, setEmpty] = useState<'words' | 'eligible' | 'reading' | null>(null);
  const active = session?.state === 'active' ? session : null;

  async function start() {
    setBusy(true); onBusyChange(true); setError(''); setEmpty(null);
    try {
      if (active) { await openPracticeWindow(); return; }
      const cards = await repository.getCards(language.code);
      if (!cards.length) { setEmpty('words'); return; }
      const history = await practiceRepository.history(language.code);
      const options = { language: language.code, languageName: language.name, writingDirection: language.direction,
        direction, size: preferences.sessionSize, chinesePrompt, showImages: FEATURES.cardImages && showImages };
      const eligible = cards.filter((card) => makePracticeItem(card, options) !== null);
      if (!eligible.length) { setEmpty('reading'); return; }
      const selected = selectPracticeCards(eligible, history, direction, options.size);
      if (!selected.length) { setEmpty('eligible'); return; }
      const items = selected.map((card) => makePracticeItem(card, options)!);
      await repository.setPreference('chinesePrompt', chinesePrompt);
      if (FEATURES.cardImages) await repository.setPreference('showImages', showImages);
      const created = await practiceRepository.start(options, items);
      onStarted(created);
      await openPracticeWindow();
    } catch { setError(p.startError); }
    finally { setBusy(false); onBusyChange(false); }
  }

  async function interrupt() {
    try { await closePracticeWindow(); }
    catch { setError(p.interruptError); }
  }

  return <>
    <section className="session-card practice-setup" aria-label={p.direction}>
      <div className="practice-setup-content">
        <span className="pill">{active?.options.languageName ?? language.name} ↔ {p.nativeLanguage}</span>
        <h2>{active ? p.active : p.direction}</h2>
        {active ? <p>{p.answered.replace('{count}', String(active.answeredCount)).replace('{total}', String(active.plannedCount))}. {p.activeHelp}</p> : <>
          <p>{p.sessionHelp.replace('{count}', String(preferences.sessionSize))}</p>
          <div className="practice-controls">
            <label>{p.direction}<select value={direction} onChange={(event) => setDirection(event.target.value as Direction)} disabled={busy}><option value="to-native">{language.name} → {p.nativeLanguage}</option><option value="to-foreign">{p.nativeLanguage} → {language.name}</option></select></label>
            {language.code === 'zh' && direction === 'to-native' && <label>{p.chineseDisplay}<select value={chinesePrompt} onChange={(event) => setChinesePrompt(event.target.value as Preferences['chinesePrompt'])} disabled={busy}><option value="pinyin">{p.pinyin}</option><option value="characters">{p.characters}</option><option value="both">{p.both}</option></select></label>}
            {FEATURES.cardImages && <label className="practice-images"><input type="checkbox" checked={showImages} onChange={(event) => setShowImages(event.target.checked)} disabled={busy} />{p.images}</label>}
          </div>
        </>}
        <div className="practice-start-actions"><button className="primary" onClick={() => { void start(); }} disabled={busy}>{busy ? p.starting : active ? p.continue : p.start}</button>{active && <button className="text-button" onClick={() => { void interrupt(); }}>{p.interrupt}</button>}</div>
      </div>
      <WordMark language={language} />
    </section>
    {empty === 'words' && <Modal title={p.noWords} onClose={() => setEmpty(null)}>
      <div className="modal-body"><p>{p.addFirstHelp.replace('{language}', language.name)}</p>{!online && <p>{p.addFirstOffline}</p>}</div>
      <footer className="modal-actions"><button className="secondary" autoFocus onClick={() => setEmpty(null)}>{p.close}</button><button className="primary" disabled={!online} onClick={() => { setEmpty(null); onAddCard(); }}>{p.addFirst}</button></footer>
    </Modal>}
    {empty && empty !== 'words' && <section className="practice-empty" role="status"><h2>{p.noEligible}</h2><p>{empty === 'reading' ? p.readingHelp : p.knownHelp}</p><button className="text-button" onClick={onOpenWords}>{p.openWords}</button></section>}
    {error && <Notice>{error}</Notice>}
  </>;
}
