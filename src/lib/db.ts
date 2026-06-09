// src/lib/db.ts
// ─────────────────────────────────────────────────────────
// שכבת ה-DB של האפליקציה — localStorage עכשיו, Supabase אחר כך
//
// כל הקוד האחר לא יודע אם זה local או ענן.
// כשתרצה לעבור ל-Supabase: תחליף רק את הפונקציות כאן.
//
// מבנה הנתונים:
//   conversations: { [id]: Conversation }
//   conversations_index: ConversationMeta[]  ← לרשימה מהירה
// ─────────────────────────────────────────────────────────

import type { Message, ChatMode } from "@/hooks/useChat";

// ── Types ─────────────────────────────────────────────────

export interface ConversationMeta {
  id: string;
  title: string;
  mode: ChatMode;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  preview: string;        // תצוגה מקדימה — ההודעה הראשונה קצרה
}

export interface Conversation extends ConversationMeta {
  messages: Message[];
}

// ── Keys ──────────────────────────────────────────────────

const KEYS = {
  index: "aip_conversations_index",
  conv:  (id: string) => `aip_conv_${id}`,
};

// ── Utils ─────────────────────────────────────────────────

function genId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function generateTitle(messages: Message[]): string {
  const firstUser = messages.find((m) => m.role === "user");
  if (!firstUser) return "שיחה חדשה";
  const text = firstUser.content || firstUser.imageMeta?.originalPrompt || firstUser.videoMeta?.originalPrompt || "";
  return text.length > 50 ? text.slice(0, 47) + "..." : text || "שיחה חדשה";
}

function generatePreview(messages: Message[]): string {
  const last = [...messages].reverse().find((m) => m.role === "assistant");
  if (!last) return "";
  if (last.imageMeta) return `🎨 ${last.imageMeta.originalPrompt.slice(0, 40)}`;
  if (last.videoMeta) return `🎬 ${last.videoMeta.originalPrompt.slice(0, 40)}`;
  return last.content.slice(0, 60);
}

// ── safe localStorage access (SSR guard) ─────────────────

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  return window.localStorage;
}

// ── Index helpers ─────────────────────────────────────────

function readIndex(): ConversationMeta[] {
  const s = getStorage();
  if (!s) return [];
  try {
    return JSON.parse(s.getItem(KEYS.index) ?? "[]");
  } catch {
    return [];
  }
}

function writeIndex(index: ConversationMeta[]): void {
  const s = getStorage();
  if (!s) return;
  // ממיינים לפי עדכון אחרון — חדש ביותר ראשון
  const sorted = [...index].sort((a, b) => b.updatedAt - a.updatedAt);
  s.setItem(KEYS.index, JSON.stringify(sorted));
}

// ── Public API ────────────────────────────────────────────

/** יצירת שיחה חדשה */
export function createConversation(mode: ChatMode): Conversation {
  const id = genId();
  const now = Date.now();
  const conv: Conversation = {
    id, title: "שיחה חדשה", mode,
    createdAt: now, updatedAt: now,
    messageCount: 0, preview: "",
    messages: [],
  };

  const s = getStorage();
  if (s) s.setItem(KEYS.conv(id), JSON.stringify(conv));

  const index = readIndex();
  index.unshift({ id, title: conv.title, mode, createdAt: now, updatedAt: now, messageCount: 0, preview: "" });
  writeIndex(index);

  return conv;
}

/** טעינת שיחה לפי ID */
export function loadConversation(id: string): Conversation | null {
  const s = getStorage();
  if (!s) return null;
  try {
    const raw = s.getItem(KEYS.conv(id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** שמירת הודעות מעודכנות לשיחה */
export function saveConversation(id: string, messages: Message[], mode: ChatMode): void {
  const s = getStorage();
  if (!s) return;

  const existing = loadConversation(id);
  const now = Date.now();

  const updated: Conversation = {
    ...(existing ?? { id, createdAt: now, mode }),
    id, mode, messages,
    updatedAt: now,
    messageCount: messages.length,
    title: generateTitle(messages),
    preview: generatePreview(messages),
  };

  s.setItem(KEYS.conv(id), JSON.stringify(updated));

  // עדכון ה-index
  const index = readIndex();
  const idx = index.findIndex((c) => c.id === id);
  const meta: ConversationMeta = {
    id, mode, title: updated.title, preview: updated.preview,
    createdAt: updated.createdAt, updatedAt: now,
    messageCount: messages.length,
  };

  if (idx >= 0) index[idx] = meta;
  else index.unshift(meta);
  writeIndex(index);
}

/** רשימת כל השיחות (metadata בלבד, ללא הודעות) */
export function listConversations(): ConversationMeta[] {
  return readIndex();
}

/** מחיקת שיחה */
export function deleteConversation(id: string): void {
  const s = getStorage();
  if (!s) return;
  s.removeItem(KEYS.conv(id));
  writeIndex(readIndex().filter((c) => c.id !== id));
}

/** מחיקת כל השיחות */
export function clearAllConversations(): void {
  const s = getStorage();
  if (!s) return;
  const index = readIndex();
  index.forEach((c) => s.removeItem(KEYS.conv(c.id)));
  s.removeItem(KEYS.index);
}

/** גודל נתונים משוער ב-KB */
export function storageSize(): number {
  const s = getStorage();
  if (!s) return 0;
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const key = s.key(i) ?? "";
    if (key.startsWith("aip_")) total += (s.getItem(key) ?? "").length;
  }
  return Math.round(total / 1024);
}
