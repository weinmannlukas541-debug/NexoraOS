import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowUp,
  Check,
  Clock,
  Copy,
  Mic,
  Pause,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { db } from '../firebase';
import { formatPhoneNumber } from '../lib/api';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import {
  getConversationId,
  lookupUserByPhone,
  purgeExpiredMessagesInConv,
  sendChatMessage,
} from '../lib/nexoraDb';
import { ChatMessage, ChatPartner, NexoraUser } from '../types';

interface MessagesAppProps {
  user: NexoraUser;
}

function formatDuration(sec: number | null): string {
  const s = Math.max(1, Math.round(sec || 1));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function remainingHoursText(expiresAtMs: number): string {
  const diffMs = Math.max(0, expiresAtMs - Date.now());
  const hrs = Math.ceil(diffMs / (60 * 60 * 1000));
  return hrs <= 1 ? 'Läuft in < 1 Std. ab' : `Läuft in ${hrs} Std. ab`;
}

function VoiceBubble({
  src,
  durationSec,
  isMine,
}: {
  src: string;
  durationSec: number | null;
  isMine: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => {
      if (el.duration && Number.isFinite(el.duration)) {
        setProgress((el.currentTime / el.duration) * 100);
      }
    };
    const onEnd = () => {
      setPlaying(false);
      setProgress(0);
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('ended', onEnd);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('ended', onEnd);
    };
  }, []);

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.play().catch(() => {});
      setPlaying(true);
    }
  }

  return (
    <div className="flex items-center gap-3 min-w-[200px] sm:min-w-[230px]">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button
        type="button"
        onClick={togglePlay}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 ${
          isMine ? 'bg-white text-sky-600' : 'bg-sky-500 text-white'
        }`}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>
      <div className="flex-1 space-y-1.5">
        <div
          className={`h-1.5 rounded-full overflow-hidden ${
            isMine ? 'bg-white/30' : 'bg-slate-300 dark:bg-slate-600'
          }`}
        >
          <div
            className={`h-full rounded-full transition-all duration-100 ${
              isMine ? 'bg-white' : 'bg-sky-500'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div
          className={`text-[11px] font-mono-num flex justify-between ${
            isMine ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <span>Sprachnachricht</span>
          <span>{formatDuration(durationSec)}</span>
        </div>
      </div>
    </div>
  );
}

export function MessagesApp({ user }: MessagesAppProps) {
  const [threads, setThreads] = useState<ChatPartner[]>([]);
  const [activePartner, setActivePartner] = useState<{
    uid: string;
    username: string;
    phoneNumber: string;
  } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [textInput, setTextInput] = useState('');
  const [lookupInput, setLookupInput] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [showNewChat, setShowNewChat] = useState(false);
  const [copiedOwn, setCopiedOwn] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);
  const shouldSendOnStopRef = useRef<boolean>(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Live listener for user's conversations
  useEffect(() => {
    const q = query(
      collection(db, 'conversations'),
      where('participants', 'array-contains', user.uid),
      limit(30)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const nowMs = Date.now();
        const items: ChatPartner[] = [];
        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          if (typeof d.expiresAtMs === 'number' && d.expiresAtMs <= nowMs) continue;
          if (typeof d.lastMessageAtMs === 'number' && d.lastMessageAtMs <= user.clearedBeforeMs) {
            continue;
          }
          const participants: string[] = Array.isArray(d.participants) ? d.participants : [];
          const partnerUid = participants.find((p) => p !== user.uid);
          if (!partnerUid) continue;
          const profile = d.participantProfiles?.[partnerUid] || {};
          items.push({
            conversationId: docSnap.id,
            uid: partnerUid,
            username: profile.username || 'Nexora-Nutzer',
            phoneNumber: profile.phoneNumber || '0000000',
            lastMessageType: d.lastMessageType === 'voice' ? 'voice' : 'text',
            lastMessagePreview: d.lastMessagePreview || '',
            lastMessageAtMs: d.lastMessageAtMs || 0,
            expiresAtMs: d.expiresAtMs || nowMs,
          });
        }
        items.sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
        setThreads(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'conversations');
      }
    );

    return unsubscribe;
  }, [user.uid, user.clearedBeforeMs]);

  // Live listener for messages in the active conversation
  const activePartnerUid = activePartner?.uid;
  useEffect(() => {
    if (!activePartnerUid) {
      setMessages([]);
      return;
    }

    const convId = getConversationId(user.uid, activePartnerUid);
    const msgPath = `conversations/${convId}/messages`;
    const q = query(
      collection(db, 'conversations', convId, 'messages'),
      orderBy('createdAtMs', 'asc'),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const nowMs = Date.now();
        const active: ChatMessage[] = [];
        const expired: ChatMessage[] = [];

        for (const d of snap.docs) {
          const data = d.data();
          const msg: ChatMessage = {
            id: d.id,
            senderId: data.senderId,
            receiverId: data.receiverId,
            senderUsername: data.senderUsername,
            senderPhone: data.senderPhone,
            type: data.type === 'voice' ? 'voice' : 'text',
            textContent: data.textContent || '',
            audioData: data.audioData || '',
            durationSec: typeof data.durationSec === 'number' ? data.durationSec : 1,
            createdAtMs: data.createdAtMs || 0,
            expiresAtMs: data.expiresAtMs || 0,
          };

          if (msg.expiresAtMs <= nowMs) {
            expired.push(msg);
          } else if (msg.createdAtMs > user.clearedBeforeMs) {
            active.push(msg);
          }
        }

        setMessages(active);
        if (expired.length > 0) {
          void purgeExpiredMessagesInConv(convId, expired);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, msgPath);
      }
    );

    return unsubscribe;
  }, [user.uid, user.clearedBeforeMs, activePartnerUid]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activePartnerUid]);

  async function handleStartNewChat(e: React.FormEvent) {
    e.preventDefault();
    setLookupError('');
    try {
      const partner = await lookupUserByPhone(lookupInput, user.uid);
      setShowNewChat(false);
      setLookupInput('');
      setActivePartner(partner);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Nummer nicht gefunden.');
    }
  }

  async function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    if (!activePartner || !textInput.trim() || sending) return;
    const text = textInput.trim();
    setSending(true);
    setError('');
    try {
      await sendChatMessage(user, activePartner, { type: 'text', textContent: text });
      setTextInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nachricht konnte nicht gesendet werden.');
    } finally {
      setSending(false);
    }
  }

  async function startRecording() {
    if (!activePartner || recording) return;
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });

      chunksRef.current = [];
      shouldSendOnStopRef.current = false;
      recordStartRef.current = Date.now();
      setRecordSec(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const durationSec = Math.max(1, (Date.now() - recordStartRef.current) / 1000);
        const sendIt = shouldSendOnStopRef.current;
        setRecording(false);
        setRecordSec(0);

        if (!sendIt || chunksRef.current.length === 0 || !activePartner) return;

        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const reader = new FileReader();
        reader.onload = async () => {
          const audioData = String(reader.result || '');
          try {
            await sendChatMessage(user, activePartner, {
              type: 'voice',
              audioData,
              durationSec,
            });
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : 'Sprachnachricht konnte nicht gesendet werden.'
            );
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();

      recordTimerRef.current = window.setInterval(() => {
        setRecordSec(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 250);
    } catch {
      setError('Mikrofon-Zugriff wurde verweigert oder ist auf diesem Gerät nicht verfügbar.');
    }
  }

  function stopAndSendRecording() {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') return;
    shouldSendOnStopRef.current = true;
    mediaRecorderRef.current.stop();
  }

  function cancelRecording() {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') return;
    shouldSendOnStopRef.current = false;
    mediaRecorderRef.current.stop();
  }

  function copyOwnNumber() {
    navigator.clipboard?.writeText(user.phoneNumber);
    setCopiedOwn(true);
    setTimeout(() => setCopiedOwn(false), 1800);
  }

  return (
    <div className="h-full w-full bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col md:grid md:grid-cols-[330px_1fr] overflow-hidden pb-14 md:pb-14">
      <aside
        className={`flex flex-col border-r border-slate-200 dark:border-slate-800 h-full overflow-hidden ${
          activePartner ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-2xl font-display font-bold tracking-tight">Nachrichten</h1>
            <button
              type="button"
              onClick={() => {
                setShowNewChat((v) => !v);
                setLookupError('');
              }}
              className="w-10 h-10 rounded-xl bg-sky-500 hover:bg-sky-400 text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Neuer Chat über 0-Nummer"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          <div className="rounded-2xl bg-slate-100 dark:bg-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Deine NexoraOS Nummer
              </div>
              <div className="text-sm font-mono-num font-bold">
                {formatPhoneNumber(user.phoneNumber)}
              </div>
            </div>
            <button
              type="button"
              onClick={copyOwnNumber}
              className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1 cursor-pointer"
            >
              {copiedOwn ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedOwn ? 'Kopiert' : 'Kopieren'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Chats werden nach 1 Tag wegen Speicher gelöscht.</span>
          </div>

          {showNewChat && (
            <form onSubmit={handleStartNewChat} className="space-y-2 pt-1">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                    placeholder="Nummer z.B. 0482917"
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  Starten
                </button>
              </div>
              {lookupError && <p className="text-xs text-rose-500">{lookupError}</p>}
            </form>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {threads.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <UserPlus className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm font-medium">Noch keine aktiven Chats</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tippe oben auf +, um jemanden über seine 0-Nummer zu erreichen.
              </p>
            </div>
          ) : (
            threads.map((t) => {
              const active = activePartner?.uid === t.uid;
              return (
                <button
                  key={t.conversationId}
                  type="button"
                  onClick={() =>
                    setActivePartner({
                      uid: t.uid,
                      username: t.username,
                      phoneNumber: t.phoneNumber,
                    })
                  }
                  className={`w-full text-left px-4 py-3.5 flex items-center gap-3 transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                  }`}
                >
                  <div className="w-11 h-11 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white font-display font-bold flex items-center justify-center shrink-0">
                    {t.username.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm truncate">{t.username}</span>
                      <span className="text-[11px] text-slate-400 font-mono-num shrink-0">
                        {formatTime(t.lastMessageAtMs)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {t.lastMessageType === 'voice' ? 'Sprachnachricht' : t.lastMessagePreview}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      <main
        className={`flex flex-col h-full overflow-hidden bg-slate-50 dark:bg-slate-950 ${
          activePartner ? 'flex' : 'hidden md:flex'
        }`}
      >
        {!activePartner ? (
          <div className="m-auto text-center p-8 max-w-sm space-y-3">
            <h2 className="text-xl font-display font-bold">Wähle einen Chat aus</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Starte links eine Unterhaltung mit einer 6-stelligen System-Nummer (Vorwahl 0) und sende Text- oder Sprachnachrichten.
            </p>
          </div>
        ) : (
          <>
            <header className="px-4 py-3 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActivePartner(null)}
                className="md:hidden w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white font-display font-bold flex items-center justify-center shrink-0">
                {activePartner.username.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">{activePartner.username}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {formatPhoneNumber(activePartner.phoneNumber)}
                </div>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
              {messages.length === 0 ? (
                <div className="text-center py-12 text-xs text-slate-500 dark:text-slate-400">
                  Noch keine Nachrichten. Schreib hallo oder nimm eine Sprachnachricht auf!
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.senderId === user.uid;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                          isMine
                            ? 'bg-sky-500 text-white rounded-br-md'
                            : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700/60 rounded-bl-md'
                        }`}
                      >
                        {m.type === 'voice' && m.audioData ? (
                          <VoiceBubble
                            src={m.audioData}
                            durationSec={m.durationSec}
                            isMine={isMine}
                          />
                        ) : (
                          <p className="whitespace-pre-wrap break-words leading-relaxed">
                            {m.textContent}
                          </p>
                        )}
                      </div>
                      <span className="mt-1 px-1 text-[10px] text-slate-400 font-mono-num">
                        {formatTime(m.createdAtMs)} · {remainingHoursText(m.expiresAtMs)}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {error && (
              <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/60 text-xs text-rose-600 dark:text-rose-200 border-t border-rose-200 dark:border-rose-900">
                {error}
              </div>
            )}

            <div className="p-3 sm:p-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
              {recording ? (
                <div className="flex items-center justify-between gap-3 h-11 px-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60">
                  <button
                    type="button"
                    onClick={cancelRecording}
                    className="w-8 h-8 rounded-full bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                    title="Verwerfen"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-2 text-sm font-medium text-rose-600 dark:text-rose-300 font-mono-num">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                    <span>Aufnahme läuft · {formatDuration(recordSec)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={stopAndSendRecording}
                    className="h-8 px-3.5 rounded-full bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Senden</span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSendText} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={startRecording}
                    title="Sprachnachricht aufnehmen"
                    className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <Mic className="w-5 h-5" />
                  </button>
                  <input
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="Nachricht schreiben..."
                    className="flex-1 h-11 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <button
                    type="submit"
                    disabled={!textInput.trim() || sending}
                    className="w-11 h-11 rounded-2xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-all cursor-pointer"
                  >
                    <ArrowUp className="w-5 h-5" />
                  </button>
                </form>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
