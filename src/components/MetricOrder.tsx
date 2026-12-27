import { EyeOff, GripVertical, Trash2 } from 'lucide-react';
import { useArrange } from '../hooks/useArrange';
import { orderMetrics } from '../utils/actions';
import type { Subject } from '../utils/insights';
import { Icon } from './Icon';
import { RowMenu } from './RowMenu';

/** The metrics as a list to drag into your own order, each with a way to hide or delete it. */
export function MetricOrder({ subjects, onHide, onDelete }: { subjects: Subject[]; onHide: (id: string) => void; onDelete: (id: string, entries: number) => void }) {
  const { items, list, said, row, grip } = useArrange<Subject>(subjects, (next) => void orderMetrics(next.map((item) => item.id)));
  return (
    <section className="card">
      <ol className="arrange" ref={list}>
        {items.map((subject, index) => (
          <li key={subject.id} {...row(subject)}>
            <button {...grip(subject, index)}><GripVertical size={18} /></button>
            <span className="row-icon" style={{ color: subject.color }}><Icon name={subject.icon} size={18} /></span>
            <strong>{subject.name}</strong>
            <RowMenu label={`More for ${subject.name}`} items={[
              { label: 'Hide', icon: <EyeOff size={16} />, onSelect: () => onHide(subject.id) },
              { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => onDelete(subject.id, subject.logs.length) },
            ]} />
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status">{said}</p>
    </section>
  );
}
