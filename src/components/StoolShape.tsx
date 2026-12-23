/** The seven stool types, drawn plainly enough to tell apart at a glance. */
export function StoolShape({ type, size = 44 }: { type: number; size?: number }) {
  const line = { stroke: '#6b4423', strokeWidth: 1.2, strokeLinecap: 'round' as const, fill: 'none' };
  return (
    <svg className="stool" viewBox="0 0 44 28" width={size} height={size * 28 / 44} aria-hidden="true" fill="#a9713c">
      {type === 1 ? <><circle cx="9" cy="18" r="4.5" /><circle cx="19" cy="11" r="4" /><circle cx="24" cy="20" r="4.6" /><circle cx="33" cy="12" r="4.2" /><circle cx="38" cy="21" r="3.4" /></> : null}
      {type === 2 ? <><circle cx="10" cy="15" r="6.5" /><circle cx="18" cy="13" r="7" /><circle cx="26" cy="15.5" r="7" /><circle cx="34" cy="14" r="6.5" /><path d="M14 9.5q-1.5 4 .5 9M22 8.500q-1 5 .5 11M30 9.500q-1 5 .5 10" {...line} /></> : null}
      {type === 3 ? <><rect x="4" y="8" width="36" height="12" rx="6" /><path d="M11 9l2 4M19 8.500l-1.500 5M26 19l1.500-4.500M33 9.500l-1 4M15 19l1-3" {...line} /></> : null}
      {type === 4 ? <path d="M4 17c0-5 5-7 11-6.500 6 .5 9-2.500 15-3.500 6-.8 11 1.500 10 5.500-1 4.500-7 4-12 5.500-6 2-11 4.500-17 4-4.500-.3-7-2-7-5Z" /> : null}
      {type === 5 ? <><path d="M4 18c0-4 3-6 6-5.500s5 2 4.500 5-3.500 4-6 3.800S4 20.500 4 18Z" /><path d="M16 11c0-3 3-5 6-4.500s4.500 2.500 4 5-3 4-5.500 3.800S16 13.500 16 11Z" /><path d="M27 19c0-3.500 3-5.500 6.500-5s6 2.500 5.500 5.200-4 3.800-7 3.600-5-1.500-5-3.800Z" /></> : null}
      {type === 6 ? <path d="M4 19c-1-3 2-4 4-5.500s1-4 4-5 5 1 7 .5 4-3 7.500-2 2 3.500 5 4.500 6 1 7 4-1 3.500-3 5-5 .5-8 1.500-5 2-8 1-5 0-8 .5-6.500-1-7.500-4Z" opacity=".85" /> : null}
      {type === 7 ? <><path d="M3 19c0-3 8-5 19-5s19 2 19 5-8 5-19 5-19-2-19-5Z" opacity=".65" /><path d="M14 4c2 3 3 4.500 3 6a3 3 0 0 1-6 0c0-1.500 1-3 3-6ZM28 6c1.500 2 2.200 3.200 2.200 4.300a2.200 2.200 0 0 1-4.400 0C25.800 9.200 26.500 8 28 6Z" /></> : null}
    </svg>
  );
}
