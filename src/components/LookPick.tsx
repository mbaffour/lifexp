import { COLORS } from '../utils/looks';
import { Icon } from './Icon';


/** An icon and a colour, for a habit or a metric. */
export function LookPick({ icons, icon, color, onPick }: { icons: string[]; icon: string; color: string; onPick: (look: { icon?: string; color?: string }) => void }) {
  return (
    <>
      <fieldset className="span-3 picker">
        <legend>Icon</legend>
        {[...new Set([icon, ...icons])].map((name) => <button type="button" key={name} className={icon === name ? 'on' : ''} aria-pressed={icon === name} aria-label={name.replace(/([a-z])([A-Z0-9])/g, '$1 $2')} onClick={() => onPick({ icon: name })}><Icon name={name} size={18} /></button>)}
      </fieldset>
      <fieldset className="span-3 picker swatches">
        <legend>Colour</legend>
        {[...new Set([...COLORS, color])].map((value) => <button type="button" key={value} className={color === value ? 'on' : ''} aria-pressed={color === value} aria-label={`Colour ${value}`} style={{ background: value }} onClick={() => onPick({ color: value })} />)}
      </fieldset>
    </>
  );
}
