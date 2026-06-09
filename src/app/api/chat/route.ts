// src/app/api/chat/route.ts — v8: System Prompt חזק + Search נקי + Temperature 0.7
// סדר עדיפות: Groq llama-3.3-70b (מהיר+חזק) → OpenRouter gemini-2.5-flash → Gemini Direct

import { needsWebSearch, webSearch } from "@/lib/webSearch";

export const runtime = "nodejs";

// ─── Types ────────────────────────────────────────────────

interface ContentPart {
  type: "text" | "image_url";
  text?: string;
  image_url?: { url: string };
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string | ContentPart[];
}

// ─── ENV check ────────────────────────────────────────────

function checkEnv() {
  const missing = ["OPENROUTER_API_KEY", "GROQ_API_KEY", "GEMINI_API_KEY"]
    .filter(k => !process.env[k]);
  if (missing.length) console.warn(`⚠️  [chat] Missing keys: ${missing.join(", ")}`);
  else console.log("✅ [chat] All keys present");
}
checkEnv();

// ─── System Prompt מרכזי וחזק ────────────────────────────
// מוגדר פעם אחת, משומש בכל הספקים

const BASE_SYSTEM = `אתה עוזר AI מומחה ברמה הגבוהה ביותר — חכם, ענייני, בעל ידע עמוק בכל תחום.

כללי תשובה:
• ענה תמיד בשפה שבה פנו אליך (עברית לעברית, אנגלית לאנגלית)
• תשובות מפורטות ומעמיקות — אל תקצר ללא סיבה
• הסבר בצורה ברורה, מובנית, עם דוגמאות כשצריך
• כשמשתמש שולח תמונה — נתח אותה לעומק: תאר מה אתה רואה, זהה אלמנטים, ענה על שאלות לגביה
• אל תגיד "אני לא יכול" — נסה תמיד לעזור
• אם יש לך ספק — אמור זאת בכנות ותן את מיטב ידיעתך
• בעברית: כתוב בצורה רהוטה וטבעית, לא מתורגמת`;

// בונה system prompt סופי — עם context חיפוש אם יש
function buildSystemPrompt(searchContext: string | null): string {
  if (!searchContext) return BASE_SYSTEM;
  return `${BASE_SYSTEM}

─── מידע עדכני מהאינטרנט ───
${searchContext}
─── סוף מידע מהאינטרנט ───

השתמש במידע הזה כשרלוונטי. אם הוא סותר את הידע שלך — העדף את המידע העדכני.`;
}

// ─── Web Search — נקי ומסונן ─────────────────────────────

async function getSearchContext(query: string): Promise<string | null> {
  if (!needsWebSearch(query)) return null;
  console.log(`🌐 [chat] Search: "${query.slice(0, 50)}"`);
  try {
    const ctx = await webSearch(query);
    if (!ctx.results.length) return null;

    // בונים context נקי — תקצירים בלבד, ללא noise
    const lines = [
      `[מידע עדכני — ${new Date().toLocaleDateString("he-IL")} — מקור: ${ctx.source}]`,
      `שאלה: ${ctx.query}`,
      "",
    ];
    for (const r of ctx.results.slice(0, 4)) {
      if (!r.content?.trim()) continue;
      // חותכים ל-300 תווים — מספיק context, לא מציף
      const snippet = r.content.trim().slice(0, 300).replace(/\n+/g, " ");
      if (r.title) lines.push(`• ${r.title}`);
      lines.push(`  ${snippet}`);
      lines.push("");
    }
    console.log(`   ✅ ${ctx.results.length} results (${ctx.source})`);
    return lines.join("\n");
  } catch (e) {
    console.error("   ❌ Search failed:", (e as Error).message);
    return null;
  }
}

// ─── SSE helpers ──────────────────────────────────────────

function createSSEStream(
  fn: (send: (t: string) => void, close: () => void, sendError: (m: string) => void) => Promise<void>
): ReadableStream {
  return new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const send = (t: string) =>
        controller.enqueue(enc.encode(`data: ${JSON.stringify({ text: t })}\n\n`));
      const close = () => {
        controller.enqueue(enc.encode("data: [DONE]\n\n"));
        controller.close();
      };
      const sendError = (m: string) => {
        controller.enqueue(enc.encode(`data: ${JSON.stringify({ error: m })}\n\n`));
        controller.close();
      };
      await fn(send, close, sendError);
    },
  });
}

async function readOpenAIStream(res: Response, send: (t: string) => void) {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const raw = line.slice(6).trim();
      if (raw === "[DONE]") return;
      try {
        const t = JSON.parse(raw).choices?.[0]?.delta?.content;
        if (t) send(t);
      } catch { /* */ }
    }
  }
}

async function readGeminiStream(res: Response, send: (t: string) => void) {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      try {
        const t = JSON.parse(line.slice(6))?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (t) send(t);
      } catch { /* */ }
    }
  }
}

// ─── Converters ───────────────────────────────────────────

function toOpenAIMessages(messages: ChatMessage[], system: string) {
  return [
    { role: "system" as const, content: system },
    ...messages.map(m => ({ role: m.role, content: m.content })),
  ];
}

function toGeminiContents(messages: ChatMessage[]) {
  return messages.map(m => {
    if (typeof m.content === "string") {
      return { role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] };
    }
    const parts = (m.content as ContentPart[]).map(p => {
      if (p.type === "text") return { text: p.text ?? "" };
      if (p.type === "image_url" && p.image_url?.url) {
        const [header, data] = p.image_url.url.split(",");
        const mimeType = header.match(/data:([^;]+)/)?.[1] ?? "image/jpeg";
        return { inlineData: { mimeType, data } };
      }
      return { text: "" };
    });
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });
}

// helper — טקסט בלבד (ל-Groq שלא תומך ב-vision)
function toTextOnly(messages: ChatMessage[]) {
  return messages.map(m => ({
    role: m.role,
    content: typeof m.content === "string"
      ? m.content
      : (m.content as ContentPart[]).find(p => p.type === "text")?.text ?? "",
  }));
}

// ─── Providers ────────────────────────────────────────────
// סדר: Groq (מהיר) → OpenRouter → Gemini Direct

async function streamGroq(
  messages: ChatMessage[], system: string, send: (t: string) => void
) {
  if (!process.env.GROQ_API_KEY) throw new Error("GROQ_API_KEY missing");
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",   // המודל החזק ביותר בGroq
      stream: true,
      temperature: 0.7,
      max_tokens: 2048,
      messages: [{ role: "system", content: system }, ...toTextOnly(messages)],
    }),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}: ${(await res.text()).slice(0, 200)}`);
  await readOpenAIStream(res, send);
}

async function streamOpenRouter(
  messages: ChatMessage[], system: string, send: (t: string) => void
) {
  if (!process.env.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY missing");
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "HTTP-Referer": "https://my-ai-platform.com",
      "X-Title": "AI Platform",
    },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash:free",  // Vision + חכם
      stream: true,
      temperature: 0.7,
      max_tokens: 2048,
      messages: toOpenAIMessages(messages, system),
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 200)}`);
  await readOpenAIStream(res, send);
}

async function streamGemini(
  messages: ChatMessage[], system: string, send: (t: string) => void
) {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY missing");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?key=${process.env.GEMINI_API_KEY}&alt=sse`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: toGeminiContents(messages),
      systemInstruction: { parts: [{ text: system }] },
      generationConfig: {
        maxOutputTokens: 2048,
        temperature: 0.7,
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
  await readGeminiStream(res, send);
}

// ─── Route Handler ────────────────────────────────────────

export async function POST(req: Request) {
  try {
    const { messages } = await req.json();
    if (!messages || !Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: "messages required" }), {
        status: 400, headers: { "Content-Type": "application/json" },
      });
    }

    // מחלצים את השאלה האחרונה לweb search
    const lastMsg = [...messages].reverse().find((m: ChatMessage) => m.role === "user");
    const lastText = typeof lastMsg?.content === "string"
      ? lastMsg.content
      : (lastMsg?.content as ContentPart[])?.find(p => p.type === "text")?.text ?? "";

    // web search + system prompt — מקבילים לא מחכים
    const searchContext = await getSearchContext(lastText);
    const systemPrompt = buildSystemPrompt(searchContext);

    const sseHeaders = {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    };

    const stream = createSSEStream(async (send, close, sendError) => {

      // ── 1. Groq — מהיר, חכם, llama-3.3-70b ─────────────
      try {
        console.log("🟡 [chat] Groq llama-3.3-70b...");
        await streamGroq(messages, systemPrompt, send);
        console.log("   ✅ Groq ok");
        close(); return;
      } catch (e) {
        console.error(`   ❌ Groq: ${(e as Error).message}`);
      }

      // ── 2. OpenRouter — gemini-2.5-flash + vision ────────
      try {
        console.log("🟢 [chat] OpenRouter gemini-2.5-flash...");
        await streamOpenRouter(messages, systemPrompt, send);
        console.log("   ✅ OpenRouter ok");
        close(); return;
      } catch (e) {
        console.error(`   ❌ OpenRouter: ${(e as Error).message}`);
      }

      // ── 3. Gemini Direct — backup ────────────────────────
      try {
        console.log("🔵 [chat] Gemini direct...");
        await streamGemini(messages, systemPrompt, send);
        console.log("   ✅ Gemini ok");
        close(); return;
      } catch (e) {
        console.error(`   ❌ Gemini: ${(e as Error).message}`);
        sendError("כל הספקים נכשלו. בדוק את המפתחות ב-.env.local");
      }
    });

    return new Response(stream, { headers: sseHeaders });

  } catch (err) {
    console.error("[chat] Route error:", err);
    return new Response(JSON.stringify({ error: "שגיאה פנימית" }), {
      status: 500, headers: { "Content-Type": "application/json" },
    });
  }
}
