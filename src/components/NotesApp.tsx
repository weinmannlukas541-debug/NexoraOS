import { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Search, Trash2 } from 'lucide-react';

interface NoteItem {
  id: string;
  title: string;
  body: string;
  updatedAt: number;
}

interface NotesAppProps {
  userId: string;
  virtualNow: Date;
}

export function NotesApp({ userId, virtualNow }: NotesAppProps) {
  const storageKey = `nexora_notes_${userId}`;
  const [notes, setNotes] = useState<NoteItem[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) return JSON.parse(raw) as NoteItem[];
    } catch {
      // ignore
    }
    return [
      {
        id: 'welcome-note',
        title: 'Willkommen in Notizen',
        body: 'Hier kannst du schnelle Notizen, Einkaufslisten und Ideen festhalten.',
        updatedAt: Date.now(),
      },
    ];
  });
  const [activeId, setActiveId] = useState<string | null>(notes[0]?.id || null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(notes));
    } catch {
      // ignore
    }
  }, [notes, storageKey]);

  const filtered = notes.filter(
    (n) =>
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.body.toLowerCase().includes(search.toLowerCase())
  );
  const activeNote = notes.find((n) => n.id === activeId) || null;

  function createNote() {
    const newNote: NoteItem = {
      id: `note-${Date.now()}`,
      title: 'Neue Notiz',
      body: '',
      updatedAt: virtualNow.getTime(),
    };
    setNotes((prev) => [newNote, ...prev]);
    setActiveId(newNote.id);
  }

  function updateNote(patch: { title?: string; body?: string }) {
    if (!activeNote) return;
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id
          ? { ...n, ...patch, updatedAt: virtualNow.getTime() }
          : n
      )
    );
  }

  function deleteNote(id: string) {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (activeId === id) setActiveId(null);
  }

  return (
    <div className="h-full w-full bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col md:grid md:grid-cols-[300px_1fr] overflow-hidden pb-14">
      <aside
        className={`flex flex-col border-r border-slate-200 dark:border-slate-800 h-full overflow-hidden ${
          activeNote ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-display font-bold tracking-tight">Notizen</h1>
            <button
              type="button"
              onClick={createNote}
              className="w-9 h-9 rounded-xl bg-amber-500 hover:bg-amber-400 text-white flex items-center justify-center cursor-pointer"
              title="Neue Notiz"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Suchen..."
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-100 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setActiveId(n.id)}
              className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                activeNote?.id === n.id
                  ? 'bg-amber-50 dark:bg-amber-950/30'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
              }`}
            >
              <div className="font-semibold text-sm truncate">{n.title || 'Ohne Titel'}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {n.body || 'Keine weiteren Details'}
              </div>
            </button>
          ))}
        </div>
      </aside>

      <main
        className={`flex flex-col h-full overflow-hidden ${
          activeNote ? 'flex' : 'hidden md:flex'
        }`}
      >
        {!activeNote ? (
          <div className="m-auto text-center p-8 text-sm text-slate-500">
            Wähle eine Notiz aus oder erstelle oben eine neue.
          </div>
        ) : (
          <div className="flex flex-col h-full">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveId(null)}
                className="md:hidden h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Notizen</span>
              </button>
              <span className="text-xs text-slate-400 font-mono-num">
                {new Date(activeNote.updatedAt).toLocaleString('de-DE')}
              </span>
              <button
                type="button"
                onClick={() => deleteNote(activeNote.id)}
                className="h-9 px-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Löschen</span>
              </button>
            </div>
            <div className="flex-1 flex flex-col p-5 sm:p-8 max-w-3xl w-full mx-auto gap-3 overflow-y-auto">
              <input
                type="text"
                value={activeNote.title}
                onChange={(e) => updateNote({ title: e.target.value })}
                placeholder="Titel..."
                className="text-2xl font-display font-bold bg-transparent focus:outline-none"
              />
              <textarea
                value={activeNote.body}
                onChange={(e) => updateNote({ body: e.target.value })}
                placeholder="Notiz schreiben..."
                className="flex-1 resize-none bg-transparent text-sm sm:text-base leading-relaxed focus:outline-none"
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
