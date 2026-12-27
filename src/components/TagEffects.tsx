import { tagEffects, type Subject } from '../utils/insights';
import { plural } from '../utils/format';

/** For a tag somebody picked: what those days look like next to the others, said as early as it is. */
export function TagEffects({ subjects, tag }: { subjects: Subject[]; tag: string }) {
  const { rows, days, others } = tagEffects(subjects, tag), early = Math.min(days, others) < 12;
  if (!rows.length) return <p className="note">After 3 days with “{tag}” and 3 without, this shows how those days compare.</p>;
  return (
    <div className="tag-effects">
      <table>
        <caption>Days with “{tag}” next to other days</caption>
        <thead><tr><th scope="col"><span className="sr-only">Metric</span></th><th scope="col">Same day</th><th scope="col">Day after</th><th scope="col">Other days</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}><th scope="row">{row.name}</th>{[row.same, row.next, row.other].map((value, i) => <td key={i}>{value === undefined ? <span aria-label="Too few days">–</span> : row.say(value)}</td>)}</tr>)}</tbody>
      </table>
      <p className="note">Averages from {plural(days, 'day')} with it and {others} without. {early ? 'That is too early to be sure: small differences here are often chance.' : 'What holds up against chance is listed under “What goes with it”.'}</p>
    </div>
  );
}
