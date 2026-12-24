import { Suspense, lazy, type ComponentProps } from 'react';
import type { TimeChart as Chart } from './Charts';

const Loaded = lazy(() => import('./Charts').then((module) => ({ default: module.TimeChart })));

/** The same chart, fetched after the page is up. The space is kept, so nothing jumps. */
export function TimeChart(props: ComponentProps<typeof Chart>) {
  return <Suspense fallback={<div className="chart-wait" style={{ height: (props.height ?? 240) + 62 }} />}><Loaded {...props} /></Suspense>;
}
