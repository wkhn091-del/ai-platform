"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useChat, type ChatMode, type ImageMeta, type VideoMeta } from "@/hooks/useChat";
import Sidebar from "@/components/Sidebar";

// ─── Ensemble badge ───────────────────────────────────────
function EnsembleBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/30">
      ✦ ENSEMBLE
    </span>
  );
}

function EnsembleStatus({ meta }: { meta: { status: string; providers?: number; successCount?: number } }) {
  if (meta.status === "gathering") return (
    <div className="flex items-center gap-2 text-xs text-violet-300 py-1">
      <span className="flex gap-0.5">{[0,1,2].map(i => (
        <span key={i} className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-bounce" style={{ animationDelay: `${i*150}ms` }} />
      ))}</span>
      שולח ל-{meta.providers ?? 3} מומחים...
    </div>
  );
  if (meta.status === "synthesizing") return (
    <div className="flex items-center gap-2 text-xs text-violet-300 py-1">
      <span className="animate-spin text-sm">⟳</span>
      מאחד {meta.successCount} תשובות...
    </div>
  );
  return null;
}

// ─── Image card ───────────────────────────────────────────
function ImageCard({ meta }: { meta: ImageMeta }) {
  const [loaded, setLoaded] = useState(false);
  const download = async () => {
    try {
      const res = await fetch(meta.imageUrl);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `image-${Date.now()}.jpg`; a.click();
      URL.revokeObjectURL(url);
    } catch { window.open(meta.imageUrl, "_blank"); }
  };

  return (
    <div className="flex flex-col gap-2 w-full max-w-sm">
      <div className={`rounded-2xl overflow-hidden border border-emerald-500/20 bg-gray-800 transition-opacity duration-500 ${loaded ? "opacity-100" : "opacity-0"}`}
        style={{ minHeight: loaded ? 0 : 160 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={meta.imageUrl}
          alt={meta.originalPrompt}
          className="w-full h-auto block"
          onLoad={() => setLoaded(true)}
        />
      </div>
      {loaded && (
        <div className="flex items-center gap-2">
          <p className="text-xs text-gray-400 truncate flex-1 min-w-0">{meta.originalPrompt}</p>
          <button onClick={download}
            className="flex-shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/30 text-emerald-300 text-xs transition-colors whitespace-nowrap">
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 1v7M3 5l3 3 3-3M1 10h10"/>
            </svg>
            הורד
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Video card ───────────────────────────────────────────
function VideoCard({ meta }: { meta: VideoMeta }) {
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const toggle = () => {
    if (!meta.frames) return;
    if (playing) { clearInterval(intervalRef.current!); setPlaying(false); }
    else {
      setPlaying(true);
      intervalRef.current = setInterval(
        () => setFrameIdx(p => (p + 1) % meta.frames!.length), 600
      );
    }
  };
  useEffect(() => () => { if (intervalRef.current) clearInterval(intervalRef.current); }, []);

  if (meta.type === "video") {
    const src = meta.videoUrl
      ?? (meta.videoBase64 ? `data:${meta.mimeType};base64,${meta.videoBase64}` : "");
    return (
      <div className="flex flex-col gap-2 w-full max-w-sm">
        <div className="relative rounded-2xl overflow-hidden border border-orange-500/20 bg-gray-900">
          <video src={src} controls loop playsInline className="w-full block"
            style={{ maxHeight: 280 }} />
          <span className="absolute top-2 left-2 text-[9px] px-1.5 py-0.5 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-300">
            🎬 {meta.source}
          </span>
        </div>
        <p className="text-xs text-gray-400 truncate">{meta.originalPrompt}</p>
      </div>
    );
  }

  if (meta.frames?.length) return (
    <div className="flex flex-col gap-2 w-full max-w-sm">
      <div className="relative rounded-2xl overflow-hidden border border-orange-500/20 bg-gray-900 group">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={meta.frames[frameIdx]}
          alt={`frame ${frameIdx + 1}`}
          className="w-full block"
          style={{ minHeight: 160, objectFit: "cover" }}
        />
        {/* Play overlay — always visible on mobile (no hover), hover on desktop */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/20 md:bg-transparent md:group-hover:bg-black/30 rounded-2xl transition-colors">
          <button onClick={toggle}
            className="w-12 h-12 rounded-full bg-white/25 hover:bg-white/35 active:bg-white/45 border border-white/30 flex items-center justify-center text-white transition-colors">
            {playing
              ? <svg width="18" height="18" fill="currentColor" viewBox="0 0 18 18"><rect x="3" y="2" width="4" height="14" rx="1"/><rect x="11" y="2" width="4" height="14" rx="1"/></svg>
              : <svg width="18" height="18" fill="currentColor" viewBox="0 0 18 18"><path d="M4 3l12 6-12 6V3z"/></svg>
            }
          </button>
        </div>
        {/* Frame dots */}
        <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-1.5">
          {meta.frames.map((_, i) => (
            <button key={i}
              onClick={() => { clearInterval(intervalRef.current!); setPlaying(false); setFrameIdx(i); }}
              className={`w-2 h-2 rounded-full transition-colors ${i === frameIdx ? "bg-orange-400" : "bg-white/30"}`}
            />
          ))}
        </div>
        <span className="absolute top-2 left-2 text-[9px] px-1.5 py-0.5 rounded-full bg-orange-500/20 border border-orange-500/40 text-orange-300">
          🖼️ frames
        </span>
      </div>
      <p className="text-xs text-gray-400 truncate">{meta.originalPrompt}</p>
    </div>
  );
  return null;
}

// ─── Generating placeholder ───────────────────────────────
function GeneratingPlaceholder({ mode }: { mode: "image" | "video" }) {
  const isV = mode === "video";
  return (
    <div className={`w-full max-w-[260px] h-40 rounded-2xl flex flex-col items-center justify-center gap-3 border ${
      isV ? "bg-gray-900 border-orange-500/20" : "bg-gray-800 border-emerald-500/20"
    }`}>
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl animate-pulse ${
        isV ? "bg-orange-600/20" : "bg-emerald-600/20"
      }`}>{isV ? "🎬" : "🎨"}</div>
      <div className="text-center">
        <p className={`text-xs font-medium ${isV ? "text-orange-300" : "text-emerald-300"}`}>
          {isV ? "מייצר סרטון..." : "מייצר תמונה..."}
        </p>
        <p className="text-[10px] text-gray-500 mt-0.5">{isV ? "~30-90 שניות" : "~5-15 שניות"}</p>
      </div>
    </div>
  );
}

// ─── Mode config ──────────────────────────────────────────
const MODES: {
  id: ChatMode; label: string; icon: string;
  activeColor: string; accentBg: string; accentRing: string;
  sendColor: string; placeholder: string;
}[] = [
  { id: "normal",   label: "צ'אט",    icon: "💬",
    activeColor: "bg-indigo-600 text-white",
    accentBg: "bg-gray-800 border-gray-700", accentRing: "focus:border-indigo-500 focus:ring-indigo-500",
    sendColor: "bg-indigo-600 hover:bg-indigo-700", placeholder: "שלח הודעה... (Ctrl+Enter)" },
  { id: "ensemble", label: "Ensemble", icon: "✦",
    activeColor: "bg-violet-600 text-white",
    accentBg: "bg-violet-950/50 border-violet-700/50", accentRing: "focus:border-violet-500 focus:ring-violet-500",
    sendColor: "bg-violet-600 hover:bg-violet-700", placeholder: "✦ שאל שאלה מורכבת — 3 מומחים..." },
  { id: "image",    label: "תמונה",   icon: "🎨",
    activeColor: "bg-emerald-600 text-white",
    accentBg: "bg-emerald-950/50 border-emerald-700/50", accentRing: "focus:border-emerald-500 focus:ring-emerald-500",
    sendColor: "bg-emerald-600 hover:bg-emerald-700", placeholder: "🎨 תאר תמונה שתרצה..." },
  { id: "video",    label: "וידאו",   icon: "🎬",
    activeColor: "bg-orange-600 text-white",
    accentBg: "bg-orange-950/50 border-orange-700/50", accentRing: "focus:border-orange-500 focus:ring-orange-500",
    sendColor: "bg-orange-600 hover:bg-orange-700", placeholder: "🎬 תאר סצנה לסרטון..." },
];

// ─── Main ─────────────────────────────────────────────────
export default function ChatPage() {
  const {
    messages, isLoading, error, mode, setMode, ensembleMeta,
    sendMessage, stopStreaming,
    convId, conversations, startNewChat, openConversation, removeConversation,
  } = useChat();

  const [input, setInput] = useState("");
  const [sidebarOpen, setSidebar] = useState(false);
  // attachment state — base64 של התמונה שהמשתמש בחר
  const [attachedImage, setAttachedImage] = useState<{ base64: string; mimeType: string; previewUrl: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setSidebar(window.innerWidth >= 1024); }, []);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, ensembleMeta]);

  // בחירת קובץ → ממיר ל-base64
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("כרגע תומכים בתמונות בלבד (JPEG, PNG, WebP, GIF)");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert("התמונה גדולה מדי — מקסימום 10MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      const [header, base64] = dataUrl.split(",");
      const mimeType = header.match(/data:([^;]+)/)?.[1] ?? "image/jpeg";
      setAttachedImage({ base64, mimeType, previewUrl: dataUrl });
    };
    reader.readAsDataURL(file);
    // מאפשר לבחור את אותו קובץ שוב
    e.target.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !attachedImage) || isLoading) return;
    const text = input;
    const img = attachedImage;
    setInput("");
    setAttachedImage(null);
    // שולחים עם תמונה אם יש
    await sendMessage(text, img ?? undefined);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") handleSubmit(e as any);
  };

  const cfg = MODES.find(m => m.id === mode)!;

  const accentText = mode === "video" ? "text-orange-400"
    : mode === "image" ? "text-emerald-400"
    : mode === "ensemble" ? "text-violet-400"
    : "text-gray-500";

  return (
    <div className="flex h-screen bg-gray-950 text-gray-100 font-sans overflow-hidden" style={{ direction: "rtl" }}>

      {/* ── Sidebar ──────────────────────────────────────── */}
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebar(false)}
        conversations={conversations}
        activeConvId={convId}
        onNewChat={startNewChat}
        onSelectConv={openConversation}
        onDeleteConv={removeConversation}
      />

      {/* ── Main ─────────────────────────────────────────── */}
      <div className="flex flex-col flex-1 min-w-0 min-h-0">

        {/* Header */}
        <header className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-3 border-b border-gray-800 bg-gray-900/80 backdrop-blur flex-shrink-0">

          {/* ☰ Hamburger */}
          <button
            onClick={() => setSidebar(v => !v)}
            className="flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center text-gray-400 hover:text-gray-200 hover:bg-gray-800 active:bg-gray-700 transition-colors"
            aria-label="תפריט שיחות"
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M3 4.5h12M3 9h12M3 13.5h12"/>
            </svg>
          </button>

          {/* Mode icon + title */}
          <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm flex-shrink-0 text-white ${
            mode === "video" ? "bg-orange-600" : mode === "image" ? "bg-emerald-600"
            : mode === "ensemble" ? "bg-violet-600" : "bg-indigo-600"
          }`}>{cfg.icon}</div>

          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate leading-tight">
              {mode === "video" ? "Video Studio" : mode === "image" ? "Image Studio"
              : mode === "ensemble" ? "Ensemble AI" : "AI Platform"}
            </p>
            <p className={`text-[10px] truncate leading-tight hidden sm:block ${accentText}`}>
              {convId ? "שיחה פעילה · נשמרת אוטומטית" : "שיחה חדשה"}
            </p>
          </div>

          {/* Mode switcher
              Mobile: אייקונים בלבד (4 × 36px = 144px)
              Desktop: אייקון + טקסט */}
          <div className="flex items-center bg-gray-800 rounded-xl p-1 gap-0.5 flex-shrink-0">
            {MODES.map(m => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                title={m.label}
                className={`rounded-lg text-xs font-medium transition-all flex items-center gap-1 px-2 py-1.5 ${
                  mode === m.id ? m.activeColor + " shadow" : "text-gray-400 hover:text-gray-200"
                }`}
              >
                <span className="text-sm leading-none">{m.icon}</span>
                {/* טקסט רק בסמי-מובייל ומעלה */}
                <span className="hidden sm:inline">{m.label}</span>
              </button>
            ))}
          </div>
        </header>

        {/* Messages */}
        <main className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4 sm:space-y-6 overscroll-contain">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-4">
              <div className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center text-2xl sm:text-3xl border ${
                mode === "video" ? "bg-orange-600/20 border-orange-500/30"
                : mode === "image" ? "bg-emerald-600/20 border-emerald-500/30"
                : mode === "ensemble" ? "bg-violet-600/20 border-violet-500/30"
                : "bg-indigo-600/20 border-indigo-500/30"
              }`}>{cfg.icon}</div>
              <div>
                <p className="text-gray-300 font-medium text-sm sm:text-base">שלח הודעה כדי להתחיל</p>
                <p className="text-gray-600 text-xs mt-1">השיחה תישמר אוטומטית</p>
              </div>
              {conversations.length > 0 && (
                <button
                  onClick={() => setSidebar(true)}
                  className="text-xs text-gray-500 hover:text-gray-300 border border-gray-700 px-3 py-2 rounded-lg hover:bg-gray-800 transition-colors"
                >
                  📂 {conversations.length} שיחות קודמות
                </button>
              )}
            </div>
          )}

          {messages.map(msg => (
            <div key={msg.id}
              className={`flex gap-2 sm:gap-3 w-full ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>

              {/* Avatar */}
              <div className={`w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold mt-0.5 ${
                msg.role === "user" ? "bg-indigo-600 text-white"
                : msg.videoMeta ? "bg-orange-700 text-white"
                : msg.imageMeta ? "bg-emerald-700 text-white"
                : msg.isEnsemble ? "bg-violet-700 text-white"
                : "bg-gray-700 text-gray-300"
              }`}>
                {msg.role === "user" ? "א"
                : msg.videoMeta ? "🎬"
                : msg.imageMeta ? "🎨"
                : msg.isEnsemble ? "✦" : "AI"}
              </div>

              {/* Content — max-w adapts: tighter on mobile */}
              <div className={`flex flex-col gap-1 min-w-0 ${
                msg.role === "user" ? "items-end max-w-[85%] sm:max-w-[80%]" : "items-start max-w-[90%] sm:max-w-[80%]"
              }`}>
                {msg.role === "assistant" && msg.isEnsemble && <EnsembleBadge />}

                {/* Thumbnail של תמונה מצורפת */}
                {msg.role === "user" && msg.attachmentPreview && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={msg.attachmentPreview}
                    alt="תמונה מצורפת"
                    className="w-40 h-40 object-cover rounded-2xl border border-indigo-400/30 mb-1"
                  />
                )}

                {msg.videoMeta ? (
                  <VideoCard meta={msg.videoMeta} />
                ) : msg.content === "generating-video" ? (
                  <GeneratingPlaceholder mode="video" />
                ) : msg.imageMeta ? (
                  <ImageCard meta={msg.imageMeta} />
                ) : msg.content === "generating-image" ? (
                  <GeneratingPlaceholder mode="image" />
                ) : msg.content ? (
                  <div className={`rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                    msg.role === "user"
                      ? "bg-indigo-600 text-white rounded-tr-sm"
                      : msg.isEnsemble
                      ? "bg-violet-900/40 border border-violet-500/20 text-gray-100 rounded-tl-sm"
                      : "bg-gray-800 text-gray-100 rounded-tl-sm"
                  }`}>
                    {msg.content}
                    {msg.role === "assistant" && isLoading && msg.id === messages[messages.length - 1]?.id && (
                      <span className={`inline-block w-0.5 h-4 ml-0.5 animate-pulse ${
                        msg.isEnsemble ? "bg-violet-400" : "bg-indigo-400"
                      }`} />
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          ))}

          {/* Ensemble status */}
          {isLoading && ensembleMeta && (
            <div className="flex gap-2 sm:gap-3">
              <div className="w-7 h-7 rounded-full bg-violet-700 flex items-center justify-center text-xs flex-shrink-0">✦</div>
              <div className="bg-violet-900/30 border border-violet-500/20 rounded-2xl rounded-tl-sm px-3 sm:px-4 py-3">
                <EnsembleStatus meta={ensembleMeta} />
              </div>
            </div>
          )}

          {error && (
            <div className="bg-red-900/30 border border-red-800 text-red-300 text-sm px-4 py-3 rounded-xl">
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </main>

        {/* ── Footer / Input ────────────────────────────── */}
        <footer className="px-3 sm:px-4 py-2 sm:py-4 border-t border-gray-800 bg-gray-900/80 backdrop-blur flex-shrink-0">

          {/* Hidden file input — accept images, מובייל נותן אפשרות מצלמה */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture={undefined}
            className="hidden"
            onChange={handleFileChange}
          />

          {/* Mode switcher */}
          <div className="flex items-center gap-1 mb-2">
            {MODES.map(m => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                title={m.label}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all flex-1 justify-center ${
                  mode === m.id ? m.activeColor + " shadow" : "text-gray-400 hover:text-gray-200 bg-gray-800/60"
                }`}
              >
                <span className="text-sm leading-none">{m.icon}</span>
                <span className="hidden sm:inline">{m.label}</span>
              </button>
            ))}
          </div>

          {/* תצוגה מקדימה של תמונה מצורפת */}
          {attachedImage && (
            <div className="mb-2 flex items-start gap-2">
              <div className="relative flex-shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={attachedImage.previewUrl}
                  alt="תצוגה מקדימה"
                  className="w-16 h-16 object-cover rounded-xl border border-gray-600"
                />
                <button
                  onClick={() => setAttachedImage(null)}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-gray-700 border border-gray-600 flex items-center justify-center text-gray-300 hover:bg-red-600 hover:text-white transition-colors"
                  title="הסר תמונה"
                >
                  <svg width="8" height="8" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M1 1l8 8M9 1L1 9"/>
                  </svg>
                </button>
              </div>
              <p className="text-[10px] text-gray-500 mt-1">תמונה מצורפת — תישלח עם ההודעה</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex gap-2 items-end">

            {/* כפתור Attachment — תמיד גלוי */}
            {mode === "normal" || mode === "ensemble" ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-gray-400 hover:text-gray-200 bg-gray-800 hover:bg-gray-700 border border-gray-700 transition-colors"
                title="צרף תמונה או צלם"
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13.5 9.5l-4-4a2.83 2.83 0 00-4 4l5 5a4.24 4.24 0 006-6l-5-5A5.66 5.66 0 002 11"/>
                </svg>
              </button>
            ) : (
              /* ריווח כדי לא לשבש את הlayout במצב תמונה/וידאו */
              <div className="w-10 flex-shrink-0" />
            )}

            <div className="flex-1 min-w-0">
              <textarea
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={cfg.placeholder.replace(" (Ctrl+Enter)", "")}
                rows={1}
                disabled={isLoading}
                dir="auto"
                className={`w-full resize-none border text-gray-100 placeholder-gray-500 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-1 transition-colors disabled:opacity-50 ${cfg.accentBg} ${cfg.accentRing}`}
                style={{ minHeight: 44, maxHeight: 120 }}
              />
            </div>

            {isLoading ? (
              <button type="button" onClick={stopStreaming}
                className="flex-shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-red-600 hover:bg-red-700 active:bg-red-800 text-white flex items-center justify-center transition-colors">
                <svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor">
                  <rect x="2" y="2" width="10" height="10" rx="1.5"/>
                </svg>
              </button>
            ) : (
              <button type="submit" disabled={!input.trim() && !attachedImage}
                className={`flex-shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-xl disabled:opacity-40 text-white flex items-center justify-center transition-colors ${cfg.sendColor}`}>
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2L8 8M14 2L9 14L8 8M14 2L2 6L8 8"/>
                </svg>
              </button>
            )}
          </form>

          <p className="hidden sm:block text-center text-gray-600 text-xs mt-2">
            Ctrl+Enter · השיחה נשמרת אוטומטית
          </p>
        </footer>
      </div>
    </div>
  );
}
