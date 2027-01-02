import { useMemo, useState } from 'react';
import { cleanTag, oneEach, tagKey, tagsFor } from '../utils/tags';
import { useLifeData } from './useLifeData';

/** What is chosen, with what still stands in the box. Nothing typed is lost because Enter was not pressed. */
export function useTags(metricId: string, first: string[], ideas: string[] = []) {
  const { metricLogs } = useLifeData(), known = useMemo(() => tagsFor(metricId, metricLogs, ideas), [metricLogs, metricId, ideas]);
  const [chosen, setChosen] = useState(first), [typed, setTyped] = useState<string | null>(null);
  // "Dairy" typed again is the "dairy" there already is.
  const spelled = (name: string) => known.find((other) => tagKey(other) === tagKey(name)) ?? cleanTag(name);
  const read = (text: string | null) => oneEach([...chosen, ...(text ?? '').split(',').map(spelled)]);
  return { known, chosen, setChosen, typed, setTyped, all: () => read(typed), add: () => { setChosen(read(typed)); setTyped(null); } };
}
