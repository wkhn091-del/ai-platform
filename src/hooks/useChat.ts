// src/hooks/useChat.ts — v7: persistence + sidebar support

import { useState, useCallback, useRef, useEffect } from "react";
import {
  createConversation, loadConversation, saveConversation,
  deleteConversation, listConversations, type ConversationMeta,
} from "@/lib/db";

// re-export so Sidebar and other components can import from one place
export type { ConversationMeta };

export type Role = "user" | "assistant";
export type ChatMode = "normal" | "ensemble" | "image" | "video";

export interface ImageMeta {
  imageUrl: string;
  originalPrompt: string;
  enhancedPrompt: string;
  width: number;
  height: number;
  model: string;
  source?: string;
}

export interface VideoMeta {
  type: "video" | "frames";
  videoBase64?: string;
  videoUrl?: string;
  mimeType?: string;
  frames?: string[];
  originalPrompt: string;
  enhancedPrompt: string;
  source: "fal.ai" | "pollinations-video" | "animated-frames";
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  isEnsemble?: boolean;
  imageMeta?: ImageMeta;
  videoMeta?: VideoMeta;
  attachmentPreview?: string; // previewUrl של תמונה שהמשתמש צירף
}

export interface EnsembleMeta {
  status: "gathering" | "synthesizing";
  providers?: number;
  successCount?: number;
}

export function useChat() {
  const [messages, setMessages]         = useState<Message[]>([]);
  const [isLoading, setIsLoading]       = useState(false);
  const [error, setError]               = useState<string | null>(null);
  const [mode, setMode]                 = useState<ChatMode>("normal");
  const [ensembleMeta, setEnsembleMeta] = useState<EnsembleMeta | null>(null);
  const [convId, setConvId]             = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationMeta[]>([]);

  const abortRef = useRef<AbortController | null>(null);

  // טעינת רשימת שיחות בהתחלה
  useEffect(() => {
    setConversations(listConversations());
  }, []);

  // שמירה אוטומטית בכל שינוי בהודעות
  useEffect(() => {
    if (!convId || messages.length === 0) return;
    saveConversation(convId, messages, mode);
    setConversations(listConversations());
  }, [messages, convId, mode]);

  // ── ניהול שיחות ──────────────────────────────────────────

  const startNewChat = useCallback(() => {
    setMessages([]);
    setError(null);
    setEnsembleMeta(null);
    setConvId(null);
  }, []);

  const openConversation = useCallback((id: string) => {
    const conv = loadConversation(id);
    if (!conv) return;
    setMessages(conv.messages);
    setMode(conv.mode);
    setConvId(id);
    setError(null);
    setEnsembleMeta(null);
  }, []);

  const removeConversation = useCallback((id: string) => {
    deleteConversation(id);
    setConversations(listConversations());
    if (convId === id) startNewChat();
  }, [convId, startNewChat]);

  // ── עזרים פנימיים ────────────────────────────────────────

  /** מוודא שיש convId — יוצר אחד אם צריך */
  const ensureConvId = useCallback((): string => {
    if (convId) return convId;
    const conv = createConversation(mode);
    setConvId(conv.id);
    return conv.id;
  }, [convId, mode]);

  // ── שליחת טקסט ───────────────────────────────────────────

  const sendTextMessage = useCallback(
    async (
      userText: string,
      currentMode: "normal" | "ensemble",
      image?: { base64: string; mimeType: string; previewUrl: string }
    ) => {
      // בונים content — טקסט בלבד או טקסט + תמונה
      const userContent = image
        ? [
            { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.base64}` } },
            { type: "text", text: userText.trim() || "נתח את התמונה הזו" },
          ]
        : userText.trim();

      const userMsg: Message = {
        id: Date.now().toString(),
        role: "user",
        content: image ? `📎 ${userText.trim() || "תמונה"}` : userText.trim(),
        // שומרים previewUrl להצגה ב-UI
        attachmentPreview: image?.previewUrl,
      };
      setMessages((prev) => [...prev, userMsg]);

      const assistantId = (Date.now() + 1).toString();
      setMessages((prev) => [...prev, { id: assistantId, role: "assistant", content: "", isEnsemble: currentMode === "ensemble" }]);

      const endpoint = currentMode === "ensemble" ? "/api/chat/ensemble" : "/api/chat";
      abortRef.current = new AbortController();

      // בונים את רשימת ההודעות לשרת
      const apiMessages = [...messages, { role: "user", content: userContent }].map((m: any) => ({
        role: m.role,
        content: typeof m.content === "string" && m.attachmentPreview
          ? m.content // הודעות ישנות עם תמונה — טקסט בלבד (base64 לא שמור)
          : m.content,
      }));

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: apiMessages }),
        signal: abortRef.current.signal,
      });

      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6);
          if (raw === "[DONE]") return;
          try {
            const parsed = JSON.parse(raw);
            if (parsed.error) { setError(parsed.error); return; }
            if (parsed.meta)  { setEnsembleMeta(parsed.meta); continue; }
            if (parsed.text)  {
              setMessages((prev) => prev.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + parsed.text } : m
              ));
            }
          } catch { /* */ }
        }
      }
    },
    [messages]
  );

  // ── שליחת תמונה ──────────────────────────────────────────

  const sendImageMessage = useCallback(async (userText: string) => {
    const userMsg: Message = { id: Date.now().toString(), role: "user", content: userText.trim() };
    setMessages((prev) => [...prev, userMsg]);
    const assistantId = (Date.now() + 1).toString();
    setMessages((prev) => [...prev, { id: assistantId, role: "assistant", content: "generating-image" }]);

    const res = await fetch("/api/image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: userText.trim() }),
    });
    if (!res.ok) throw new Error("Image API error");
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    setMessages((prev) => prev.map((m) =>
      m.id === assistantId ? { ...m, content: "", imageMeta: data as ImageMeta } : m
    ));
  }, [messages]);

  // ── שליחת וידאו ──────────────────────────────────────────

  const sendVideoMessage = useCallback(async (userText: string) => {
    const userMsg: Message = { id: Date.now().toString(), role: "user", content: userText.trim() };
    setMessages((prev) => [...prev, userMsg]);
    const assistantId = (Date.now() + 1).toString();
    setMessages((prev) => [...prev, { id: assistantId, role: "assistant", content: "generating-video" }]);

    const res = await fetch("/api/video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: userText.trim() }),
    });
    if (!res.ok) throw new Error("Video API error");
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    setMessages((prev) => prev.map((m) =>
      m.id === assistantId ? { ...m, content: "", videoMeta: data as VideoMeta } : m
    ));
  }, [messages]);

  // ── sendMessage ───────────────────────────────────────────

  const sendMessage = useCallback(async (
    userText: string,
    image?: { base64: string; mimeType: string; previewUrl: string }
  ) => {
    if (!userText.trim() && !image) return;
    if (isLoading) return;
    setError(null);
    setEnsembleMeta(null);
    setIsLoading(true);
    ensureConvId();

    try {
      if (mode === "video")         await sendVideoMessage(userText);
      else if (mode === "image")    await sendImageMessage(userText);
      else                          await sendTextMessage(userText, mode, image);
    } catch (err: any) {
      if (err.name !== "AbortError") {
        setError(err.message || "שגיאה בשליחת ההודעה");
      }
    } finally {
      setIsLoading(false);
      setEnsembleMeta(null);
    }
  }, [isLoading, mode, ensureConvId, sendTextMessage, sendImageMessage, sendVideoMessage]);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    setIsLoading(false);
    setEnsembleMeta(null);
  }, []);

  return {
    // chat state
    messages, isLoading, error, mode, setMode, ensembleMeta,
    sendMessage, stopStreaming,
    // conversation management
    convId, conversations,
    startNewChat, openConversation, removeConversation,
  };
}
