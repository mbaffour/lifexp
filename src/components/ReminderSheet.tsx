import { useState } from 'react';
import { Bell } from 'lucide-react';
import type { HabitFrequency } from '../types';
import { downloadBlob } from '../utils/export';
import { reminderFile } from '../utils/reminders';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

/** Reminders come from the phone's calendar, so they work with LifeXP closed. */
export function ReminderSheet({ id, name, path, frequency, time, onSave, onClose }: { id: string; name: string; path: string; frequency: HabitFrequency; time?: string; onSave?: (time: string) => unknown; onClose: () => void }) {
  const toast = useToast();
  const [at, setAt] = useState(time ?? '09:00');
  const add = async () => {
    if (!at) return false;
    downloadBlob(`lifexp-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'reminder'}.ics`, reminderFile({ id, name, time: at, frequency, url: `${window.location.href.split('#')[0]}#${path}` }), 'text/calendar');
    await onSave?.(at);
    toast('Reminder saved. Open the file to add it to your calendar.');
  };
  return (
    <Sheet title={`Remind me: ${name}`} icon={<Bell size={20} />} onClose={onClose} onSubmit={add}>
          <p className="note">This makes a repeating calendar event with an alert, so it reminds you even when LifeXP is closed. To stop it, delete the event in your calendar.</p>
          <label>Time<input type="time" value={at} onChange={(e) => setAt(e.target.value)} /></label>
          <div className="sheet-actions"><button className="btn primary lg">Get the calendar event</button></div>
    </Sheet>
  );
}
