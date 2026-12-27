import { Component, createRef, type ReactNode } from 'react';
import { EASE, calm } from '../utils/motion';

type Place = { top: number; left: number; width: number; height: number };
interface Props {
  as?: 'ul' | 'ol' | 'div';
  className?: string;
  children: ReactNode;
  /** When this changes the list is simply another list, such as another day or another search. */
  still?: string;
  /** Measure against the screen, for a stack that hangs from the bottom. */
  pinned?: boolean;
}
/** More rows than this and nobody can follow them anyway. */
const MANY = 80;

/**
 * A list whose rows move to their new places instead of jumping, and fade when they come and go.
 * It looks at the rows just before and just after React changes them. A class, because only a class
 * is asked in between (getSnapshotBeforeUpdate).
 */
export class Glide extends Component<Props> {
  host = createRef<HTMLElement>();

  rows = () => [...(this.host.current?.children ?? [])].filter((row) => !(row as HTMLElement).dataset.ghost) as HTMLElement[];
  places(rows: HTMLElement[]) {
    const box = this.props.pinned ? { top: 0, left: 0 } : this.host.current!.getBoundingClientRect();
    return new Map(rows.map((row): [HTMLElement, Place] => { const at = row.getBoundingClientRect(); return [row, { top: at.top - box.top, left: at.left - box.left, width: at.width, height: at.height }]; }));
  }

  getSnapshotBeforeUpdate(before: Props) {
    const rows = this.rows();
    return before.still !== this.props.still || rows.length > MANY || document.hidden || calm() ? null : this.places(rows);
  }

  componentDidUpdate(_: Props, __: unknown, old: Map<HTMLElement, Place> | null) {
    const host = this.host.current, rows = this.rows();
    if (!host || !old || rows.length > MANY) return;
    rows.forEach((row) => row.getAnimations().forEach((move) => { if (move.id === 'glide') move.cancel(); }));
    const now = this.places(rows), fresh = rows.filter((row) => !old.has(row)), lost = [...old].filter(([row]) => row.parentNode !== host);
    rows.forEach((row) => {
      const was = old.get(row), is = now.get(row)!, by = was ? was.top - is.top : 0;
      if (Math.abs(by) < 1) return;
      // A row that goes far would cross all the others, so it fades in where it lands.
      const far = Math.abs(by) > is.height * 1.6 && lost.length + fresh.length === 0;
      row.animate(far ? { opacity: [0, 1] } : { transform: [`translateY(${by}px)`, 'none'] }, { id: 'glide', duration: 220, easing: EASE });
    });
    // On the first fill, or when a whole page of rows is added, appearing at once is calmer.
    if (old.size && fresh.length < 7) fresh.forEach((row) => row.animate({ opacity: [0, 1] }, { id: 'glide', duration: 180, easing: 'ease-out' }));
    if (this.props.pinned || lost.length > 6) return;
    lost.forEach(([row, at]) => {
      const ghost = row.cloneNode(true) as HTMLElement;
      ghost.dataset.ghost = 'true';
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.querySelectorAll('[id]').forEach((part) => part.removeAttribute('id'));
      Object.assign(ghost.style, { position: 'absolute', top: `${at.top}px`, left: `${at.left}px`, width: `${at.width}px`, height: `${at.height}px`, margin: '0', pointerEvents: 'none' });
      host.append(ghost);
      const fade = ghost.animate({ opacity: [1, 0] }, { duration: 140, easing: 'ease-out', fill: 'forwards' });
      fade.onfinish = fade.oncancel = () => ghost.remove();
    });
  }

  render() {
    const { as: Tag = 'ul', className = '', children } = this.props;
    return <Tag ref={this.host as never} className={`glide ${className}`}>{children}</Tag>;
  }
}
