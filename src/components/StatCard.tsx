import { Icon } from './Icon';

export function StatCard({
  title,
  value,
  detail,
  icon,
  tone = 'violet',
}: {
  title: string;
  value: string | number;
  detail?: string;
  icon: string;
  tone?: 'violet' | 'emerald' | 'cyan' | 'coral' | 'gold' | 'slate';
}) {
  return (
    <article className={`stat-card tone-${tone}`}>
      <div className="stat-icon">
        <Icon name={icon} size={18} />
      </div>
      <div>
        <p>{title}</p>
        <strong>{value}</strong>
        {detail ? <span>{detail}</span> : null}
      </div>
    </article>
  );
}
