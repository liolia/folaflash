import type { SessionView } from '../domain/models';
import { practiceText as p } from '../i18n/practice';

export function SessionSummary({ session, compact = false }: { session: SessionView; compact?: boolean }) {
  return <section className={`session-summary ${compact ? 'summary-compact' : ''}`} aria-label={p.lastResult}>
    <h2>{session.state === 'completed' ? p.completed : p.interrupted}</h2>
    <p>{session.options.languageName} · {p.answered.replace('{count}', String(session.answeredCount)).replace('{total}', String(session.plannedCount))}</p>
    <dl className="result-counts"><div><dt>{p.correctCount}</dt><dd>{session.correct}</dd></div><div><dt>{p.skippedCount}</dt><dd>{session.skipped}</dd></div></dl>
    {!compact && <p className="result-help">{session.state === 'completed' ? p.completedHelp : p.interruptedHelp}</p>}
  </section>;
}
