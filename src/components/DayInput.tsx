import { useState } from 'react';
import { FIRST_DAY, isRealDay, todayKey } from '../utils/dates';

/**
 * A date that takes you somewhere as soon as it is picked. Typing the year 2025 passes through
 * 0002, 0020 and 0202, so only a day that can be meant is passed on. The rest stays in the field.
 */
export function DayInput({ value, min = FIRST_DAY, max = todayKey(), onPick }: { value: string; min?: string; max?: string; onPick: (day: string) => void }) {
  const [draft, setDraft] = useState(value), [shown, setShown] = useState(value);
  if (value !== shown) { setShown(value); setDraft(value); }
  return <input type="date" value={draft} min={min} max={max} onBlur={() => setDraft(value)} onChange={(e) => { const day = e.target.value; setDraft(day); if (isRealDay(day, min) && day <= max) onPick(day); }} />;
}
