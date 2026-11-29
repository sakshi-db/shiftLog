import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Sparkles,
  CheckCircle2,
  Trash2,
  X,
  Copy,
  Check,
  ClipboardList,
  MessageCircle,
  Clock,
  CalendarDays,
  FileText,
  AlertTriangle,
  Languages,
  ChevronDown,
  Braces,
} from 'lucide-react';
import type { OvertimeEntry, ParsedDraft, ParseInfo } from '@/types';
import { loadEntries, saveEntries, loadLanguage, saveLanguage } from '@/lib/storage';
import { parseNote, detectLanguageMix, toDateTimeLocal, LANGUAGE_OPTIONS } from '@/lib/parse';
import type { LanguageMode } from '@/lib/parse';
import { formatDate, formatTime, todayLabel, monthLabel, sameMonth } from '@/lib/format';

type Tab = 'logger' | 'logbook';

const WAVE_BARS = [0.9, 0.5, 1, 0.65, 0.8, 0.45, 0.95, 0.6, 0.75, 0.5, 0.85, 0.55, 0.7, 0.4, 0.9, 0.6];

function Logo({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-cyan-500 p-1 shadow-glow-cyan ${className}`}>
      <ClipboardList className="h-full w-full text-slate-950" strokeWidth={2.5} />
    </span>
  );
}

function Waveform() {
  return (
    <div className="flex h-16 items-center justify-center gap-1.5" aria-hidden="true">
      {WAVE_BARS.map((peak, i) => (
        <span
          key={i}
          className="w-1.5 origin-center rounded-full bg-gradient-to-t from-emerald-500 to-cyan-400"
          style={{
            height: `${peak * 100}%`,
            animation: `waveBar 0.9s ease-in-out ${i * 0.09}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

function StatChip({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="glass-card flex items-center gap-2.5 rounded-xl px-3 py-2">
      {icon}
      <div className="leading-tight">
        <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">{label}</p>
        <p className="font-mono text-sm font-bold text-emerald-400">{value}</p>
      </div>
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>('logger');
  const [entries, setEntries] = useState<OvertimeEntry[]>(() => loadEntries());

  // Voice logger state
  const [isListening, setIsListening] = useState(false);
  const [employeeName, setEmployeeName] = useState('');
  const [note, setNote] = useState('');
  const [draft, setDraft] = useState<ParsedDraft | null>(null);
  const [parseInfo, setParseInfo] = useState<ParseInfo | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const [speechSupported, setSpeechSupported] = useState(true);

  // Language preference state
  const [langMode, setLangMode] = useState<LanguageMode>(() => loadLanguage());
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  // Logbook state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Summary modal state
  const [showSummary, setShowSummary] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    saveEntries(entries);
  }, [entries]);

  useEffect(() => {
    saveLanguage(langMode);
  }, [langMode]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current?.state === 'recording') {
        mediaRecorderRef.current.stop();
      }

      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const activeLangOption = LANGUAGE_OPTIONS.find((o) => o.id === langMode) ?? LANGUAGE_OPTIONS[0];

  function handleSelectLanguage(mode: LanguageMode) {
    setLangMode(mode);
    setLangMenuOpen(false);
  }

  const monthEntries = useMemo(() => {
    const now = new Date();
    return entries
      .filter((e) => sameMonth(new Date(e.workedAt), now))
      .sort((a, b) => new Date(b.workedAt).getTime() - new Date(a.workedAt).getTime());
  }, [entries]);

  const monthTotal = useMemo(
    () => monthEntries.reduce((sum, e) => sum + e.hours, 0),
    [monthEntries]
  );

  const sortedEntries = useMemo(
    () =>
      [...entries].sort((a, b) => new Date(b.workedAt).getTime() - new Date(a.workedAt).getTime()),
    [entries]
  );

  function stopListening() {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  }

  async function startListening() {
    setDraft(null);
    setParseInfo(null);
    setVoiceError('');
    setNote('');
    setSpeechSupported(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      audioChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });

        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;

        if (!audioBlob.size) {
          setVoiceError('No audio recorded. Please try again.');
          setIsListening(false);
          return;
        }

        setVoiceError('Transcribing audio...');

        try {
          const formData = new FormData();
          formData.append('audio', audioBlob, 'recording.webm');

          const response = await fetch(`${import.meta.env.VITE_API_URL}/api/transcribe`, {
            method: 'POST',
            body: formData,
          });

          const result = await response.json();

          if (!response.ok) {
            throw new Error(result.error || 'Transcription failed.');
          }

          if (!result.text?.trim()) {
            throw new Error('No speech detected. Please try again.');
          }

          setNote(result.text.trim());
          setVoiceError('');
        } catch (error) {
          setVoiceError(
            error instanceof Error
              ? error.message
              : 'Transcription failed. Please try again.',
          );
        } finally {
          setIsListening(false);
        }
      };

      recorder.onerror = () => {
        setVoiceError('Audio recording failed. Please try again.');
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setIsListening(false);
      };

      recorder.start();
      setIsListening(true);
    } catch (error) {
      setSpeechSupported(false);
      setIsListening(false);

      setVoiceError(
        error instanceof Error
          ? error.message
          : 'Could not access microphone. Please check permissions.',
      );
    }
  }

  function handleParse() {
    if (!note.trim()) return;
    const parsed = parseNote(note, langMode);
    setDraft(parsed);
    setParseInfo(detectLanguageMix(note));
  }

  function handleConfirmSave() {
    if (!draft || !employeeName.trim() || !note.trim()) return;

    const hours = parseFloat(draft.hours);
    if (Number.isNaN(hours) || hours <= 0 || !draft.task.trim()) return;

    const entry: OvertimeEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      employeeName: employeeName.trim(),
      transcript: note.trim(),
      workedAt: new Date(draft.workedAt).toISOString(),
      task: draft.task.trim(),
      hours: Math.round(hours * 100) / 100,
      createdAt: new Date().toISOString(),
      status: 'submitted',
    };

    setEntries((prev) => [...prev, entry]);
    setDraft(null);
    setParseInfo(null);
    setNote('');
    setIsListening(false);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 2500);
  }

  function handleDelete(id: string) {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    setConfirmDeleteId(null);
  }

  function buildSummary(): string {
    const lines = [
      `Overtime Summary — ${monthLabel()}`,
      `Total: ${monthTotal.toFixed(1)} hrs across ${monthEntries.length} entries`,
      '',
    ];
    monthEntries.forEach((e, i) => {
      lines.push(`${i + 1}. ${formatDate(e.workedAt)} — ${e.hours.toFixed(1)} hrs`);
      lines.push(`   ${e.task}`);
    });
    return lines.join('\n');
  }

  async function handleCopySummary() {
    try {
      await navigator.clipboard.writeText(buildSummary());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked; user can still select text manually
    }
  }

  function handleWhatsAppShare() {
    const text = encodeURIComponent(buildSummary());
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  }

  const hoursValid = draft !== null && parseFloat(draft.hours) > 0;
  const taskValid = draft !== null && draft.task.trim().length > 0;
  const nameValid = employeeName.trim().length > 0;

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/85 px-4 pb-3 pt-5 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Logo />
            <div>
              <h1 className="text-lg font-extrabold leading-none tracking-tight">
                Shift<span className="text-gradient">Log</span>
              </h1>
              <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                <CalendarDays className="h-3 w-3" />
                {todayLabel()}
              </p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <StatChip
              icon={<Clock className="h-5 w-5 text-cyan-400" />}
              label="This month"
              value={`${monthTotal.toFixed(1)}h`}
            />
            {/* Language badge + picker */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setLangMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={langMenuOpen}
                aria-label="Change language preference"
                className="flex items-center gap-1.5 rounded-full border border-cyan-500/40 bg-cyan-500/10 py-1 pl-2 pr-1.5 text-[10px] font-bold text-cyan-300 transition-all hover:bg-cyan-500/20 active:scale-95"
              >
                <Languages className="h-3 w-3" />
                {activeLangOption.label}
                <ChevronDown className={`h-3 w-3 transition-transform ${langMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              {langMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setLangMenuOpen(false)} />
                  <div
                    role="menu"
                    className="animate-scale-in absolute right-0 top-full z-20 mt-2 w-56 rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-2xl"
                  >
                    {LANGUAGE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={langMode === opt.id}
                        onClick={() => handleSelectLanguage(opt.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors ${langMode === opt.id ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-300 hover:bg-slate-800'
                          }`}
                      >
                        <span>
                          <span className="block text-xs font-bold">{opt.label}</span>
                          <span className="block text-[10px] text-slate-500">{opt.hint}</span>
                        </span>
                        {langMode === opt.id && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 pb-24 pt-5">
        {tab === 'logger' ? (
          <div className="space-y-5">
            {/* Voice Logger Card */}
            <section className="glass-card animate-fade-up rounded-2xl p-5 shadow-glow-emerald/5">
              <div className="relative flex flex-col items-center">
                {isListening && (
                  <div className="pointer-events-none absolute top-1/2 left-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 animate-glow-pulse rounded-full bg-emerald-500/25 blur-3xl" />
                )}
                <button
                  type="button"
                  onClick={() => (isListening ? stopListening() : startListening())}
                  aria-pressed={isListening}
                  aria-label={isListening ? 'Stop and review note' : 'Tap to record'}
                  className={`relative z-10 flex h-28 w-28 items-center justify-center rounded-full border transition-all duration-300 active:scale-95 ${isListening
                    ? 'border-rose-400/60 bg-rose-500/15 text-rose-300 shadow-glow-danger'
                    : 'border-emerald-400/40 bg-gradient-to-br from-emerald-500/20 to-cyan-500/10 text-emerald-300 shadow-glow-emerald hover:from-emerald-500/30 hover:to-cyan-500/20'
                    }`}
                >
                  {isListening ? (
                    <Square className="h-10 w-10 fill-current" />
                  ) : (
                    <Mic className="h-12 w-12" strokeWidth={1.8} />
                  )}
                </button>
                <p className="mt-4 text-sm font-semibold text-slate-200">
                  {isListening ? 'Listening… tap to finish' : 'Tap to record'}
                </p>
                <p className="mt-1 text-center text-xs text-slate-400">
                  {isListening
                    ? 'Speak freely. Tap when you are finished.'
                    : 'Speak in any language(s) you feel comfortable in.'}
                </p>
                {langMode === 'auto' && (
                  <p className="mt-1 text-center text-[10px] text-cyan-400/80">
                    You can mix languages while speaking
                  </p>
                )}
                {isListening && <Waveform />}
              </div>

              {voiceError && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-300"
                >
                  {voiceError}
                </div>
              )}

              {!speechSupported && (
                <p className="mt-2 text-xs text-slate-400">
                  Voice input is unavailable. You can still type your overtime note.
                </p>
              )}

              {/* Live transcription / note box */}
              <div className="mt-5">
                <label htmlFor="note" className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-400">
                  <span>Your Recording</span>
                  {note.trim() && <span className="text-emerald-400">{note.trim().length} chars</span>}
                </label>
                <textarea
                  id="note"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Aaj 2 hours extra baith kar payroll data finalize kiya…"
                  className="w-full resize-none rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
                <button
                  type="button"
                  onClick={handleParse}
                  disabled={!note.trim()}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-3 text-sm font-bold text-slate-950 transition-all enabled:hover:brightness-110 enabled:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Sparkles className="h-4 w-4" />
                  Review my work
                </button>
              </div>

              <div className="mb-4">
                <label htmlFor="employee-name" className="mb-1.5 block text-xs font-medium text-slate-400">
                  Employee name
                </label>
                <input
                  id="employee-name"
                  type="text"
                  value={employeeName}
                  onChange={(e) => setEmployeeName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full rounded-xl border px-4 py-3 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </section>

            {/* Saved flash */}
            {savedFlash && (
              <div className="animate-scale-in flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                Saved successfully
              </div>
            )}

            {/* Review / draft card */}
            {draft && (
              <section className="animate-fade-up rounded-2xl border border-cyan-500/30 bg-slate-900/70 p-5 backdrop-blur-xl">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-cyan-400" />
                    <h2 className="text-sm font-bold text-cyan-300">Your work summary</h2>
                  </div>
                  {parseInfo && (
                    <span className="flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                      <Languages className="h-3 w-3" />
                      {parseInfo.languages.join(' + ')}
                    </span>
                  )}
                </div>
                {parseInfo && parseInfo.techTerms.length > 0 && (
                  <div className="mb-4 flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2">
                    <Braces className="h-3 w-3 shrink-0 text-emerald-400" />
                    <span className="text-[10px] font-medium text-slate-400">Tech terms kept intact:</span>
                    {parseInfo.techTerms.map((term) => (
                      <span
                        key={term}
                        className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
                      >
                        {term}
                      </span>
                    ))}
                  </div>
                )}
                <div className="space-y-4">
                  <div>
                    <label htmlFor="draft-when" className="mb-1 block text-xs font-medium text-slate-400">
                      Date & Time
                    </label>
                    <input
                      id="draft-when"
                      type="datetime-local"
                      value={toDateTimeLocal(draft.workedAt)}
                      onChange={(e) =>
                        setDraft({ ...draft, workedAt: new Date(e.target.value).toISOString() })
                      }
                      className="w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5 font-mono text-sm text-slate-100 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 [color-scheme:dark]"
                    />
                  </div>
                  <div>
                    <label htmlFor="draft-task" className="mb-1 block text-xs font-medium text-slate-400">
                      What I did
                    </label>
                    <textarea
                      id="draft-task"
                      rows={2}
                      value={draft.task}
                      onChange={(e) => setDraft({ ...draft, task: e.target.value })}
                      className="w-full resize-none rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5 text-sm leading-relaxed text-slate-100 focus:border-cyan-500/60 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="draft-hours" className="mb-1 block text-xs font-medium text-slate-400">
                      Extra hours
                    </label>
                    <div className="relative">
                      <input
                        id="draft-hours"
                        type="number"
                        min="0"
                        step="0.25"
                        inputMode="decimal"
                        value={draft.hours}
                        onChange={(e) => setDraft({ ...draft, hours: e.target.value })}
                        placeholder="e.g. 2"
                        className="w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5 pr-10 font-mono text-sm font-bold text-emerald-300 focus:border-emerald-500/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                      <Clock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleConfirmSave}
                    disabled={!hoursValid || !taskValid || !nameValid}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-300 transition-all enabled:hover:bg-emerald-500/25 enabled:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Save my entry
                  </button>
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* My Logbook header */}
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-100">Logbook</h2>
                <p className="text-xs text-slate-400">
                  {monthEntries.length} entries this month · {monthTotal.toFixed(1)} hrs
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSummary(true)}
                disabled={monthEntries.length === 0}
                className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-bold text-cyan-300 transition-all enabled:hover:bg-cyan-500/20 enabled:active:scale-95 disabled:opacity-40"
              >
                <FileText className="h-3.5 w-3.5" />
                Summary
              </button>
            </div>

            {/* Entry list */}
            {sortedEntries.length === 0 ? (
              <div className="glass-card mt-8 flex flex-col items-center rounded-2xl px-6 py-12 text-center">
                <ClipboardList className="h-10 w-10 text-slate-600" />
                <p className="mt-4 text-sm font-semibold text-slate-300">No entries yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Log your first overtime from the Voice Logger tab
                </p>
              </div>
            ) : (
              <ul className="space-y-3">
                {sortedEntries.map((entry, idx) => {
                  const showMonthDivider =
                    idx === 0 || !sameMonth(new Date(entry.workedAt), new Date(sortedEntries[idx - 1].workedAt));
                  return (
                    <li key={entry.id} className="space-y-3">
                      {showMonthDivider && (
                        <p className="pt-1 text-[11px] font-bold uppercase tracking-widest text-slate-500">
                          {monthLabel(new Date(entry.workedAt))}
                        </p>
                      )}
                      <article className="glass-card animate-fade-up rounded-xl p-4 transition-colors hover:border-slate-700">
                        <div className="flex items-start justify-between gap-3">
                          {/* Left side */}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-slate-200">
                                {formatDate(entry.workedAt)}
                              </span>
                              <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cyan-300">
                                Overtime
                              </span>
                              <span className="font-mono text-xs text-slate-500">
                                {formatTime(entry.workedAt)}
                              </span>
                            </div>

                            <p className="mt-2 text-xs font-medium text-slate-500">
                              {entry.employeeName || 'Employee'}
                            </p>

                            <p className="mt-1 text-sm leading-relaxed text-slate-300">
                              {entry.task}
                            </p>

                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                                {entry.status || 'submitted'}
                              </span>

                              {entry.transcript && (
                                <details className="text-xs text-slate-500">
                                  <summary className="cursor-pointer">Original report</summary>
                                  <p className="mt-2 whitespace-pre-wrap">{entry.transcript}</p>
                                </details>
                              )}
                            </div>
                          </div>

                          {/* Right side */}
                          <div className="flex shrink-0 flex-col items-end gap-2">
                            <span className="flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-mono text-sm font-bold text-emerald-300">
                              <Clock className="h-3.5 w-3.5" />
                              {entry.hours.toFixed(1)}h
                            </span>

                            {confirmDeleteId === entry.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(entry.id)}
                                  className="rounded-md bg-rose-500/20 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/30"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-md bg-slate-700/50 px-2 py-1 text-[10px] font-bold text-slate-300 hover:bg-slate-700"
                                >
                                  Keep
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(entry.id)}
                                aria-label="Delete entry"
                                className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </main>

      {/* Bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-800/80 bg-slate-950/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-md">
          {(
            [
              { id: 'logger' as const, label: 'Voice Logger', icon: Mic },
              { id: 'logbook' as const, label: 'Logbook', icon: ClipboardList },
            ]
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex flex-1 flex-col items-center gap-1 py-3 text-[11px] font-semibold transition-colors ${tab === id ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
                }`}
            >
              <Icon className="h-5 w-5" />
              {label}
              {tab === id && <span className="h-0.5 w-8 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400" />}
            </button>
          ))}
        </div>
      </nav>

      {/* Summary modal */}
      {showSummary && (
        <div className="fixed inset-0 z-30 flex items-end justify-center sm:items-center">
          <div
            className="absolute inset-0 animate-fade-in bg-slate-950/80 backdrop-blur-sm"
            onClick={() => setShowSummary(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Monthly overtime summary"
            className="animate-scale-in relative z-10 w-full max-w-md rounded-t-3xl border border-slate-800 bg-slate-900 p-5 shadow-2xl sm:rounded-3xl"
          >
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-slate-100">
                  <FileText className="h-4 w-4 text-cyan-400" />
                  {monthLabel()} Summary
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {monthEntries.length} entries · {monthTotal.toFixed(1)} hrs total
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSummary(false)}
                aria-label="Close summary"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-slate-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {monthEntries.length === 0 ? (
              <div className="flex flex-col items-center rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-10 text-center">
                <AlertTriangle className="h-8 w-8 text-slate-600" />
                <p className="mt-3 text-sm text-slate-400">No entries logged this month yet</p>
              </div>
            ) : (
              <>
                <div className="mb-3 rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-2 font-mono text-sm text-emerald-300">
                  Total: {monthTotal.toFixed(1)} hrs
                </div>
                <pre className="max-h-72 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70 p-4 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-slate-300 no-scrollbar">
                  {buildSummary()}
                </pre>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-4 py-3 text-sm font-bold text-slate-200 transition-all hover:bg-slate-800 active:scale-[0.98]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-400" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" /> Copy
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleWhatsAppShare}
                    className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-3 text-sm font-bold text-slate-950 transition-all hover:brightness-110 active:scale-[0.98]"
                  >
                    <MessageCircle className="h-4 w-4" />
                    WhatsApp
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
