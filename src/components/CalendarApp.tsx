import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';

interface CalendarEvent {
  id: string;
  dateKey: string;
  title: string;
}

interface CalendarAppProps {
  userId: string;
  virtualNow: Date;
}

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CalendarApp({ userId, virtualNow }: CalendarAppProps) {
  const todayKey = toDateKey(virtualNow);
  const [viewYear, setViewYear] = useState(virtualNow.getFullYear());
  const [viewMonth, setViewMonth] = useState(virtualNow.getMonth());
  const [selectedKey, setSelectedKey] = useState(todayKey);
  const [eventTitle, setEventTitle] = useState('');

  const storageKey = `nexora_calendar_${userId}`;
  const [events, setEvents] = useState<CalendarEvent[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as CalendarEvent[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(events));
    } catch {
      // ignore
    }
  }, [events, storageKey]);

  const monthCells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; key: string | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ day: null, key: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, key });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('de-DE', {
    month: 'long',
    year: 'numeric',
  });

  const dayEvents = events.filter((e) => e.dateKey === selectedKey);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function jumpToToday() {
    setViewYear(virtualNow.getFullYear());
    setViewMonth(virtualNow.getMonth());
    setSelectedKey(todayKey);
  }

  function addEvent(e: React.FormEvent) {
    e.preventDefault();
    const t = eventTitle.trim();
    if (!t) return;
    setEvents((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, dateKey: selectedKey, title: t },
    ]);
    setEventTitle('');
  }

  return (
    <div className="h-full w-full overflow-y-auto bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-display font-bold tracking-tight capitalize">
              {monthLabel}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Systemdatum: {virtualNow.toLocaleDateString('de-DE')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={jumpToToday}
              className="h-9 px-3.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold cursor-pointer"
            >
              Heute
            </button>
            <button
              type="button"
              onClick={prevMonth}
              className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={nextMonth}
              className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 shadow-sm">
          <div className="grid grid-cols-7 text-center text-xs font-semibold text-slate-400 pb-3">
            {WEEKDAYS.map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {monthCells.map((c, idx) => {
              if (!c.day || !c.key) return <div key={idx} />;
              const isToday = c.key === todayKey;
              const isSelected = c.key === selectedKey;
              const hasEvent = events.some((ev) => ev.dateKey === c.key);
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setSelectedKey(c.key!)}
                  className={`h-11 sm:h-13 rounded-2xl flex flex-col items-center justify-center text-sm font-mono-num font-semibold relative transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-rose-500 text-white shadow-sm'
                      : isToday
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{c.day}</span>
                  {hasEvent && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                        isSelected ? 'bg-white' : 'bg-rose-500'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-bold">
              Termine am {selectedKey.split('-').reverse().join('.')}
            </h2>
          </div>

          <form onSubmit={addEvent} className="flex gap-2">
            <input
              type="text"
              value={eventTitle}
              maxLength={80}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="Neuer Termin oder Erinnerung..."
              className="flex-1 h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            <button
              type="submit"
              className="h-10 px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Hinzufügen</span>
            </button>
          </form>

          {dayEvents.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Keine Einträge für diesen Tag.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {dayEvents.map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">{ev.title}</span>
                  <button
                    type="button"
                    onClick={() => setEvents((prev) => prev.filter((x) => x.id !== ev.id))}
                    className="w-8 h-8 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-500 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
