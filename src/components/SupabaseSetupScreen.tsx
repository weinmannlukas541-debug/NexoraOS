import { useState } from 'react';
import { Check, Copy, Database, ExternalLink, RefreshCw } from 'lucide-react';

interface SupabaseSetupScreenProps {
  supabaseUrl: string;
  schemaSql: string;
  onRetry: () => Promise<void>;
}

export function SupabaseSetupScreen({
  supabaseUrl,
  schemaSql,
  onRetry,
}: SupabaseSetupScreenProps) {
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notReadyMsg, setNotReadyMsg] = useState('');

  const projectRef = supabaseUrl.replace('https://', '').split('.')[0];
  const sqlEditorUrl = `https://supabase.com/dashboard/project/${projectRef}/sql/new`;

  function handleCopy() {
    navigator.clipboard?.writeText(schemaSql);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  async function handleCheck() {
    setChecking(true);
    setNotReadyMsg('');
    try {
      await onRetry();
      setNotReadyMsg('Die Tabellen wurden noch nicht gefunden. Bitte im Supabase SQL-Editor auf "Run" klicken.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-slate-950 text-white flex items-center justify-center p-4 sm:p-8">
      <div className="max-w-2xl w-full rounded-3xl bg-slate-900 border border-slate-800 p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight">
              Supabase Datenbank einmalig aktivieren
            </h1>
            <p className="text-sm text-slate-300 mt-1 leading-relaxed">
              NexoraOS ist mit deinem Supabase-Projekt verbunden. Da du nur den öffentlichen Schlüssel geteilt hast, müssen die Tabellen einmalig im Supabase SQL-Editor erstellt werden.
            </p>
          </div>
        </div>

        <ol className="space-y-3 text-sm text-slate-200 bg-slate-950/60 border border-slate-800 rounded-2xl p-4 sm:p-5">
          <li>1. Klicke unten auf <strong>SQL-Code kopieren</strong>.</li>
          <li>
            2. Öffne deinen Supabase SQL-Editor, füge den Code ein und klicke auf <strong>Run</strong>.
          </li>
          <li>3. Klicke danach hier auf <strong>Verbindung prüfen</strong>.</li>
        </ol>

        <div className="relative rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>supabase/schema.sql</span>
            <button
              type="button"
              onClick={handleCopy}
              className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Kopiert!' : 'SQL-Code kopieren'}</span>
            </button>
          </div>
          <pre className="p-4 text-[11px] text-slate-300 overflow-x-auto max-h-56 font-mono-num leading-relaxed">
            {schemaSql}
          </pre>
        </div>

        {notReadyMsg && (
          <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2.5">
            {notReadyMsg}
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <a
            href={sqlEditorUrl}
            target="_blank"
            rel="noreferrer"
            className="flex-1 h-12 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <span>Supabase SQL-Editor öffnen</span>
            <ExternalLink className="w-4 h-4" />
          </a>
          <button
            type="button"
            disabled={checking}
            onClick={handleCheck}
            className="flex-1 h-12 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Prüfe...' : 'Verbindung prüfen'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
