// src/components/Sidebar.tsx — Mobile-first responsive

"use client";

import { useEffect, useRef } from "react";
import type { ConversationMeta, ChatMode } from "@/hooks/useChat";

function ModeIcon({ mode }: { mode: ChatMode }) {
  const icons: Record<ChatMode, string> = {
    normal: "💬", ensemble: "✦", image: "🎨", video: "🎬",
  };
  return <span className="text-sm flex-shrink-0">{icons[mode] ?? "💬"}</span>;
}

function ConvItem({ conv, isActive, onClick, onDelete }: {
  conv: ConversationMeta;
  isActive: boolean;
  onClick: () => void;
  onDelete: (e: React.MouseEvent) => void;
}) {
  const date = new Date(conv.updatedAt).toLocaleDateString("he-IL", {
    day: "numeric", month: "short",
  });

  return (
    <button
      onClick={onClick}
      className={`group w-full text-right px-3 py-2.5 rounded-xl transition-all flex items-start gap-2 ${
        isActive ? "bg-gray-700 text-white" : "text-gray-400 hover:bg-gray-800 hover:text-gray-200"
      }`}
    >
      <ModeIcon mode={conv.mode} />
      <div className="flex-1 min-w-0 text-right">
        <p className={`text-xs font-medium truncate ${isActive ? "text-white" : "text-gray-300"}`}>
          {conv.title}
        </p>
        {conv.preview && (
          <p className="text-[10px] text-gray-500 truncate mt-0.5">{conv.preview}</p>
        )}
        <p className="text-[9px] text-gray-600 mt-0.5">{date}</p>
      </div>
      {/* מחיקה — תמיד גלויה במובייל (אין hover), מוסתרת בdesktop עד hover */}
      <button
        onClick={onDelete}
        className="flex-shrink-0 opacity-100 md:opacity-0 md:group-hover:opacity-100 w-6 h-6 rounded flex items-center justify-center text-gray-500 hover:text-red-400 hover:bg-gray-700 transition-all"
        title="מחק שיחה"
      >
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M1 3h10M4 3V2h4v1M5 5.5v4M7 5.5v4M2 3l.8 7.2A1 1 0 003.8 11h4.4a1 1 0 001-.8L10 3"/>
        </svg>
      </button>
    </button>
  );
}

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  conversations: ConversationMeta[];
  activeConvId: string | null;
  onNewChat: () => void;
  onSelectConv: (id: string) => void;
  onDeleteConv: (id: string) => void;
}

export default function Sidebar({
  isOpen, onClose, conversations, activeConvId,
  onNewChat, onSelectConv, onDeleteConv,
}: SidebarProps) {
  const sidebarRef = useRef<HTMLDivElement>(null);

  // סגירה בלחיצה מחוץ — מובייל בלבד
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: MouseEvent) => {
      if (
        window.innerWidth < 1024 &&
        sidebarRef.current &&
        !sidebarRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOpen, onClose]);

  // מניעת גלילת body כשה-drawer פתוח במובייל
  useEffect(() => {
    if (isOpen && window.innerWidth < 1024) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [isOpen]);

  const now = Date.now();
  const ONE_DAY = 86_400_000;
  const today     = conversations.filter(c => now - c.updatedAt < ONE_DAY);
  const yesterday = conversations.filter(c => now - c.updatedAt >= ONE_DAY && now - c.updatedAt < 2 * ONE_DAY);
  const older     = conversations.filter(c => now - c.updatedAt >= 2 * ONE_DAY);

  function renderGroup(label: string, items: ConversationMeta[]) {
    if (!items.length) return null;
    return (
      <div className="mb-4">
        <p className="text-[10px] font-semibold text-gray-600 uppercase tracking-wider px-3 mb-1">
          {label}
        </p>
        <div className="space-y-0.5">
          {items.map(c => (
            <ConvItem
              key={c.id}
              conv={c}
              isActive={c.id === activeConvId}
              onClick={() => { onSelectConv(c.id); onClose(); }}
              onDelete={e => { e.stopPropagation(); onDeleteConv(c.id); }}
            />
          ))}
        </div>
      </div>
    );
  }

  const content = (
    <div
      ref={sidebarRef}
      className="h-full w-72 bg-gray-900 flex flex-col"
      style={{ direction: "rtl" }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-gray-800 flex-shrink-0">
        <span className="text-sm font-semibold text-gray-200">שיחות</span>
        {/* X — תמיד גלוי, סוגר ב-mobile ומשאיר פתוח ב-desktop */}
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-500 hover:text-gray-300 hover:bg-gray-800 transition-colors"
          title="סגור"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M2 2l10 10M12 2L2 12"/>
          </svg>
        </button>
      </div>

      {/* + New Chat */}
      <div className="px-3 py-3 border-b border-gray-800 flex-shrink-0">
        <button
          onClick={() => { onNewChat(); onClose(); }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-sm font-medium transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M7 1v12M1 7h12"/>
          </svg>
          שיחה חדשה
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto px-2 py-3 overscroll-contain">
        {conversations.length === 0 ? (
          <div className="text-center py-12 text-gray-600">
            <p className="text-2xl mb-2">💬</p>
            <p className="text-xs">עדיין אין שיחות</p>
            <p className="text-[10px] mt-1">שלח הודעה ראשונה</p>
          </div>
        ) : (
          <>
            {renderGroup("היום", today)}
            {renderGroup("אתמול", yesterday)}
            {renderGroup("קודם", older)}
          </>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-gray-800 flex-shrink-0">
        <p className="text-[10px] text-gray-600 text-center">
          {conversations.length} שיחות · נשמר בדפדפן
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* ── MOBILE: Drawer (fixed overlay) ── */}
      {/* Backdrop */}
      <div
        className={`lg:hidden fixed inset-0 bg-black/60 z-40 transition-opacity duration-300 ${
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        onClick={onClose}
      />
      {/* Drawer panel — slides in from right (RTL) */}
      <div
        className={`lg:hidden fixed top-0 right-0 h-full z-50 transform transition-transform duration-300 ease-in-out ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {content}
      </div>

      {/* ── DESKTOP: Static sidebar ── */}
      <div
        className={`hidden lg:flex flex-col flex-shrink-0 border-l border-gray-800 transition-all duration-300 ${
          isOpen ? "w-72" : "w-0 overflow-hidden"
        }`}
      >
        {isOpen && content}
      </div>
    </>
  );
}
