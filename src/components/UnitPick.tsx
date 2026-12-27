import type { WeightUnit } from '../types';

/** Kilograms or pounds. Whoever shows it converts with `changeWeightUnit` when the person saves. */
export function UnitPick({ value, onPick }: { value: WeightUnit; onPick: (unit: WeightUnit) => void }) {
  return (
    <div className="seg unit-pick" role="group" aria-label="Weight unit">
      {(['kg', 'lbs'] as const).map((unit) => <button type="button" key={unit} className={value === unit ? 'on' : ''} aria-pressed={value === unit} onClick={() => onPick(unit)}>{unit}</button>)}
    </div>
  );
}
