/** The streak flame. Colour comes from the surrounding `flame-*` class; the core grows with the stage. */
export function FlameMark({ stage = 0, size = 30 }: { stage?: number; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 2.5c.6 3-1.2 4.6-2.6 6.2C8 10.3 7 11.8 7 14a5 5 0 0 0 10 0c0-2.1-.9-3.6-1.9-4.8-.3 1.2-1 2-2 2.3.5-3.3-.1-6.4-1.1-9Z" fill="currentColor" />
      {stage >= 1 ? <path d="M6.4 9.2C5 10.8 4.2 12.4 4.2 14.4c0 1.8.7 3.4 1.8 4.5-.6-1.4-.9-3-.8-4.9.1-1.8.5-3.4 1.2-4.8Z" fill="currentColor" opacity=".7" /> : null}
      {stage >= 2 ? <path d="M17.6 9.2c1.4 1.6 2.2 3.2 2.2 5.2 0 1.8-.7 3.4-1.8 4.5.6-1.4.9-3 .8-4.9-.1-1.8-.5-3.4-1.2-4.8Z" fill="currentColor" opacity=".7" /> : null}
      <path d="M12 21a3 3 0 0 1-3-3c0-1.5 1-2.4 1.8-3.3.2 1 .8 1.6 1.6 1.8-.1-1 .3-2 .9-2.7.9 1 1.7 2.2 1.7 4.2a3 3 0 0 1-3 3Z" fill="var(--flame-core, #fff)" opacity=".6" />
    </svg>
  );
}
