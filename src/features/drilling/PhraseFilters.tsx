import type { Phrase } from './models';
import { phraseLabels } from './domain';
import { d } from './text';

export function PhraseFilters({ phrases, topic, grammar, onTopic, onGrammar, disabled = false }: {
  phrases: Phrase[]; topic: string; grammar: string; onTopic: (value: string) => void; onGrammar: (value: string) => void; disabled?: boolean;
}) {
  const topics = phraseLabels(phrases, 'topic'), grammars = phraseLabels(phrases, 'grammar');
  return <div className="phrase-filters">
    <label>{d.topic}<select value={topic} disabled={disabled} onChange={(event) => onTopic(event.target.value)}><option value="">{d.allTopics}</option>{topics.map((value) => <option key={value} value={value}>{value}</option>)}{topic && !topics.includes(topic) && <option value={topic}>{topic}</option>}</select></label>
    <label>{d.grammar}<select value={grammar} disabled={disabled} onChange={(event) => onGrammar(event.target.value)}><option value="">{d.allGrammar}</option>{grammars.map((value) => <option key={value} value={value}>{value}</option>)}{grammar && !grammars.includes(grammar) && <option value={grammar}>{grammar}</option>}</select></label>
  </div>;
}

export function PhraseTags({ topic, grammar, disabled, onTopic, onGrammar }: {
  topic: string; grammar: string; disabled: boolean; onTopic: (value: string) => void; onGrammar: (value: string) => void;
}) {
  return <><div className="phrase-tags-inputs">
    <label>{d.topic}<input value={topic} maxLength={120} disabled={disabled} placeholder={d.topicExample} onChange={(event) => onTopic(event.target.value)} /><small>{d.optional}</small></label>
    <label>{d.grammar}<input value={grammar} maxLength={160} disabled={disabled} placeholder={d.grammarExample} onChange={(event) => onGrammar(event.target.value)} /><small>{d.optional}</small></label>
  </div><small>{d.tagsHelp}</small></>;
}
