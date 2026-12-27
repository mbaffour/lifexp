import { Annoyed, Battery, BatteryFull, BatteryLow, BatteryMedium, BatteryWarning, Frown, Laugh, Meh, Smile, type LucideIcon } from 'lucide-react';

interface Scale { words: [string, string, string, string, string]; faces?: LucideIcon[] }
const SCALES: [RegExp, Scale][] = [
  [/\b(mood|happy|happiness|feeling|day)\b/i, { words: ['Awful', 'Bad', 'Okay', 'Good', 'Great'], faces: [Frown, Annoyed, Meh, Smile, Laugh] }],
  [/\b(energy|alertness|awake)\b/i, { words: ['Drained', 'Low', 'Okay', 'Good', 'Full'], faces: [BatteryWarning, BatteryLow, Battery, BatteryMedium, BatteryFull] }],
  [/\b(stress|anxiety|anxious|worry|tension|anger)\b/i, { words: ['Calm', 'A little', 'Some', 'High', 'Extreme'] }],
  [/\b(pain|ache|aches|headaches?|migraines?|cramps?|bloating|nausea|reflux|heartburn|itch(ing)?|fatigue|tired(ness)?|symptoms?|soreness|cough|gas)\b/i, { words: ['Barely', 'Mild', 'Medium', 'Strong', 'Severe'] }],
  [/\b(quality|sleep|focus|rating|motivation|confidence|meal|food|diet)\b/i, { words: ['Awful', 'Poor', 'Okay', 'Good', 'Great'] }],
];
const PLAIN: Scale = { words: ['Very low', 'Low', 'Middle', 'High', 'Very high'] };
const scaleFor = (name: string) => SCALES.find(([names]) => names.test(name))?.[1] ?? PLAIN;

/** The word for a number on this scale: 7 of 10 is "Good" for a mood. */
const scaleWord = (name: string, value: number, top: number) => (value >= 1 && value <= top ? scaleFor(name).words[Math.min(4, Math.ceil((value / top) * 5) - 1)] : '');

/**
 * 1 to 10, or 1 to 5, in words. A word is one tap and enough. The exact number is there for those who
 * want it, and is what is saved, as it always was: a word on a scale of ten is its higher number.
 */
export function ScalePick({ name, top, color, value, onPick }: { name: string; top: number; color: string; value: string; onPick: (value: string) => void }) {
  const { words, faces } = scaleFor(name), at = value ? words.indexOf(scaleWord(name, Number(value), top)) : -1;
  return (
    <div className="scale-pick" style={{ '--tone': color } as React.CSSProperties}>
      <div className="scale-words" role="group" aria-label={name}>
        {words.map((word, i) => {
          const Face = faces?.[i], own = String(Math.round(((i + 1) * top) / 5));
          return (
            <button type="button" key={word} data-focus={i === 0 ? '' : undefined} aria-pressed={at === i} aria-label={`${word}, ${own} of ${top}`} onClick={() => onPick(own)}>
              {Face ? <Face size={28} strokeWidth={1.75} aria-hidden="true" /> : <i aria-hidden="true"><b style={{ height: `${(i + 1) * 20}%` }} /></i>}
              <span>{word}</span>
            </button>
          );
        })}
      </div>
      {top > 5 ? (
        <div className="pick-row exact" role="group" aria-label={`${name}, 1 to ${top}`} style={{ gridTemplateColumns: `repeat(${top}, minmax(0, 1fr))` }}>
          {Array.from({ length: top }, (_, i) => String(i + 1)).map((n) => <button type="button" key={n} aria-pressed={value === n} onClick={() => onPick(n)}>{n}</button>)}
        </div>
      ) : null}
    </div>
  );
}
