/**
 * Reads a CSV export from another app and works out what is in it. Pure, so it can be tested.
 * It knows the layouts of Daylio and Loop Habit Tracker, a sheet with a column for each thing,
 * and a list with a date, a name and a value on each line.
 */
export interface Series { name: string; days: { date: string; time?: string; value: number }[]; skips: string[]; kind: 'habit' | 'metric'; unit: string; scale: boolean; /** Just something that happened, with no promise to do it every day. */ happens?: boolean }
export interface Parsed { from: string; series: Series[]; notes: { date: string; text: string }[]; unread: number; unclearDates: boolean }

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, ''), first = clean.split(/\r?\n/, 1)[0];
  const mark = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (quoted) {
      if (char === '"' && clean[i + 1] === '"') { cell += '"'; i += 1; } else if (char === '"') quoted = false; else cell += char;
    } else if (char === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (char === mark) { row.push(cell.trim()); cell = ''; }
    else if (char === '\n' || char === '\r') { if (char === '\r' && clean[i + 1] === '\n') i += 1; row.push(cell.trim()); cell = ''; if (row.some(Boolean)) rows.push(row); row = []; }
    else cell += char;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const real = (year: number, month: number, day: number) => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return year > 1970 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : undefined;
};
/** Any common way to write a date. 3/4/2024 needs `dayFirst` to know which is which. */
export function readDate(text: string, dayFirst = false, year?: string) {
  let found = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (found) return real(+found[1], +found[2], +found[3]);
  found = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/);
  if (found) { const full = +found[3] < 100 ? 2000 + +found[3] : +found[3]; return dayFirst ? real(full, +found[2], +found[1]) : real(full, +found[1], +found[2]); }
  const month = MONTHS.findIndex((name) => text.toLowerCase().includes(name)) + 1;
  const whole = text.match(/\b(\d{4})\b/)?.[1] ?? year, day = text.replace(/\b\d{4}\b/, '').match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/)?.[1];
  return month && whole && day ? real(+whole, month, +day) : undefined;
}
const readTime = (text = '') => {
  const found = text.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?/i);
  if (!found) return undefined;
  const hour = found[3] ? (+found[1] % 12) + (found[3].toLowerCase() === 'p' ? 12 : 0) : +found[1];
  return hour < 24 && +found[2] < 60 ? `${String(hour).padStart(2, '0')}:${found[2]}` : undefined;
};

/** "reading" as "Reading". A name with a capital anywhere was written that way on purpose. */
export const capital = (name: string) => (name === name.toLowerCase() ? name.charAt(0).toUpperCase() + name.slice(1) : name);
/** "running", "runs" and "run" as the same word. */
function stem(word: string) {
  const bare = word.length > 5 && /ing$/.test(word) ? word.slice(0, -3) : word.length > 4 && /ed$/.test(word) ? word.slice(0, -2) : word.length > 3 && /[^s]s$/.test(word) ? word.slice(0, -1) : word;
  return bare.replace(/([bdfgmnprt])\1$/, '$1').replace(/(.{3,})e$/, '$1');
}
const stems = (name: string) => new Set(name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word && !['a', 'an', 'the', 'my', 'some', 'of', 'to', 'go', 'for'].includes(word)).map(stem));
/** What the person already has under nearly the same name: "Read" for "reading", "Go for a walk" for "walking". */
export function similar<T extends { name: string }>(name: string, own: T[]): T | undefined {
  const asked = stems(name);
  return asked.size ? own.find((item) => { const has = stems(item.name); return has.size === asked.size && [...asked].every((word) => has.has(word)); }) : undefined;
}

const YES = /^(1|yes|y|true|x|✓|✔|✅|done|completed?|yes_manual)$/i, NO = /^(0|-1|no|n|false|-|❌|missed|unknown|yes_auto|)$/i, SKIP = /^(skip|skipped)$/i;
const MOODS: Record<string, number> = { rad: 10, awesome: 10, great: 9, good: 8, happy: 8, okay: 6, ok: 6, meh: 6, neutral: 6, bad: 4, sad: 4, awful: 2, terrible: 2 };
const number = (text: string) => { const value = Number(/^-?\d+,\d{1,2}$/.test(text) ? text.replace(',', '.') : text.replace(/,(?=\d{3}\b)/g, '')); return text !== '' && Number.isFinite(value) ? value : undefined; };

export function readExport(text: string, dayFirst?: boolean): Parsed {
  const [header = [], ...rows] = parseCsv(text), names = header.map((name) => name.toLowerCase().replace(/[\s-]+/g, '_'));
  const col = (...options: string[]) => options.map((option) => names.indexOf(option)).find((index) => index >= 0) ?? -1;
  const dateAt = col('full_date', 'date', 'day', 'timestamp', 'datetime', 'logged_at', 'created_at');
  if (dateAt < 0 || !rows.length) throw new Error('There is no date column in that file, so its days cannot be read.');
  const yearAt = col('year'), timeAt = col('time');
  const slashed = rows.flatMap((row) => row[dateAt]?.match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d/) ?? []).filter((_, i) => i % 3);
  const firsts = slashed.filter((_, i) => i % 2 === 0).map(Number), seconds = slashed.filter((_, i) => i % 2 === 1).map(Number);
  const mustBeDay = firsts.some((value) => value > 12), mustBeMonth = seconds.some((value) => value > 12);
  const order = mustBeDay ? true : mustBeMonth ? false : dayFirst ?? false;
  const series = new Map<string, Series>(), notes: Parsed['notes'] = [];
  let unread = 0;
  const into = (name: string, kind: Series['kind'], unit = 'times', scale = false) => {
    const key = name.trim(), found = series.get(key.toLowerCase()) ?? { name: key, days: [], skips: [], kind, unit, scale };
    series.set(key.toLowerCase(), found);
    return found;
  };
  const dated = rows.flatMap((row) => { const date = readDate(row[dateAt] ?? '', order, row[yearAt]); if (!date) unread += 1; return date ? [{ row, date, time: readTime(row[timeAt] ?? row[dateAt]) }] : []; });
  const finish = (from: string): Parsed => ({ from, series: [...series.values()].filter((item) => item.days.length), notes, unread, unclearDates: slashed.length > 0 && !mustBeDay && !mustBeMonth });

  const mood = col('mood'), activities = col('activities');
  if (mood >= 0 && activities >= 0) {
    const noteAt = col('note'), titleAt = col('note_title');
    dated.forEach(({ row, date, time }) => {
      const value = MOODS[row[mood]?.toLowerCase()] ?? number(row[mood] ?? '');
      if (value !== undefined) into('Mood', 'metric', '/10', true).days.push({ date, time, value });
      else if (row[mood]) unread += 1;
      new Set((row[activities] ?? '').split('|').map((item) => item.trim()).filter(Boolean)).forEach((name) => { const item = into(name, 'habit'); item.happens = true; item.days.push({ date, time, value: 1 }); });
      const note = [row[titleAt], row[noteAt]].filter(Boolean).join('\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
      if (note) notes.push({ date, text: note });
    });
    return finish('Daylio');
  }

  const nameAt = col('habit', 'habit_name', 'name', 'metric', 'activity', 'tracker', 'item', 'title'), valueAt = col('value', 'count', 'amount', 'quantity', 'total', 'status', 'done', 'completed');
  if (nameAt >= 0) {
    const unitAt = col('unit', 'units'), skipAt = col('skipped'), kindAt = col('kind', 'type'), noteAt = col('note', 'notes');
    dated.forEach(({ row, date, time }) => {
      const kind = row[kindAt]?.toLowerCase(), raw = valueAt < 0 ? '1' : row[valueAt] ?? '';
      if (kind === 'note') { if (row[noteAt]) notes.push({ date, text: row[noteAt] }); return; }
      if (!row[nameAt]) { unread += 1; return; }
      if (YES.test(row[skipAt] ?? '') || SKIP.test(raw)) { into(row[nameAt], 'habit').skips.push(date); return; }
      const value = number(raw) ?? (YES.test(raw) ? 1 : undefined);
      if (value === undefined) { if (!NO.test(raw)) unread += 1; return; }
      if (value > 0 || kind === 'metric') into(row[nameAt], kind === 'metric' || (kind !== 'habit' && names[nameAt] === 'metric') ? 'metric' : 'habit', row[unitAt] || 'times').days.push({ date, time, value });
    });
    return finish('A list');
  }

  const columns = header.map((name, index) => ({ name, index })).filter(({ name, index }) => name && index !== dateAt && index !== yearAt && index !== timeAt);
  const cells = columns.flatMap(({ index }) => dated.map(({ row }) => row[index] ?? ''));
  // Loop writes 2 for done, 3 for skipped, 1 for a day it filled in itself, and 0 or -1 for not done.
  const loop = cells.every((cell) => /^(-1|0|1|2|3|yes_manual|yes_auto|no|skip|unknown|)$/i.test(cell)) && cells.some((cell) => /^(-1|yes_manual|unknown)$/i.test(cell)) && cells.some((cell) => /^(2|yes_manual)$/i.test(cell));
  columns.forEach(({ name, index }) => {
    const own = dated.map(({ row }) => row[index] ?? ''), yesNo = loop || own.every((cell) => YES.test(cell) || NO.test(cell) || SKIP.test(cell));
    dated.forEach(({ date, time }, i) => {
      const cell = own[i];
      if (loop ? /^(3|skip)$/i.test(cell) : SKIP.test(cell)) into(name, 'habit').skips.push(date);
      else if (loop ? /^(2|yes_manual)$/i.test(cell) : yesNo && YES.test(cell)) into(name, 'habit').days.push({ date, time, value: 1 });
      else if (!yesNo) { const value = number(cell); if (value !== undefined) into(name, 'metric', '').days.push({ date, time, value }); else if (cell) unread += 1; }
    });
  });
  return finish(loop ? 'Loop Habit Tracker' : 'A sheet with a column for each thing');
}
