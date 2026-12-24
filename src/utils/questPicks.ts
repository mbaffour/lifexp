/** Which quests today started with, so they stay put while the day fills up. */
const KEY = 'lifexp.quests.v1';

export function questPicks(day: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { day?: string; keys?: unknown } | null;
    return saved?.day === day && Array.isArray(saved.keys) ? saved.keys.map(String) : [];
  } catch {
    return [];
  }
}

export function keepQuestPicks(day: string, keys: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ day, keys }));
  } catch {
    /* storage full or blocked: quests may change during the day */
  }
}
