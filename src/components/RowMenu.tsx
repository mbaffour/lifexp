import { useEffect, useRef, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';

export interface RowMenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
}

/** A small overflow menu for the actions a row does not need on its face. */
export function RowMenu({ items, label = 'More actions' }: { items: RowMenuItem[]; label?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const el = ref.current;
      if (el?.open && !el.contains(event.target as Node)) el.open = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && ref.current?.open) ref.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  // The last row of a page has no room below: the bar on a phone would cover the menu, so it opens upwards.
  const place = () => {
    const el = ref.current, pop = el?.querySelector<HTMLElement>('.menu-pop');
    if (!el || !pop) return;
    pop.classList.remove('up');
    if (!el.open) return;
    const floor = document.querySelector('.mobile-nav')?.getBoundingClientRect(), bottom = floor?.height ? floor.top : window.innerHeight;
    if (pop.getBoundingClientRect().bottom > bottom && el.getBoundingClientRect().top > pop.offsetHeight + 12) pop.classList.add('up');
  };
  return (
    <details className="menu" ref={ref} onToggle={place}>
      <summary className="icon-btn" aria-label={label} title={label}>
        <MoreHorizontal size={18} />
      </summary>
      <div className="menu-pop" role="menu">
        {items.map((item) => (
          <button
            key={item.label}
            role="menuitem"
            className={item.danger ? 'danger' : ''}
            onClick={() => {
              if (ref.current) ref.current.open = false;
              item.onSelect();
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </details>
  );
}
