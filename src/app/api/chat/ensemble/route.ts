// src/app/api/chat/ensemble/route.ts
// ─────────────────────────────────────────────────────────
// Ensemble AI — מצב מומחים
//
// זרימה:
//   1. שולח את השאלה ב-Promise.all ל-3 ספקים במקביל
//   2. אוסף את התשובות (גם אם חלקן נכשלו)
//   3. שולח את כולן ל-Gemini לסינתזה
//   4. מזרים את התשובה המאוחדת למשתמש
// ─────────────────────────────────────────────────────────

export const runtime = "nodejs";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

// ── 1. איסוף תשובה מלאה (לא stream) מ-OpenRouter ────────

async function fetchFromOpenRouter(
  messages: ChatMessage[]
): Promise<string> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "HTTP-Referer": "https://my-ai-platform.com",
      "X-Title": "AI Platform Ensemble",
    },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash:free",
      stream: false, // כאן אנחנו רוצים תשובה מלאה, לא stream
      messages: [
        { role: "system", content: "אתה מומחה AI. ענה בפירוט ובדיוק." },
        ...messages,
      ],
    }),
  });

  if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
  const json = await res.json();
  const text = json.choices?.[0]?.message?.content;
  if (!text) throw new Error("OpenRouter: empty response");
  return text;
}

// ── 2. איסוף תשובה מלאה מ-Groq ──────────────────────────

async function fetchFromGroq(messages: ChatMessage[]): Promise<string> {
  const res = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        stream: false,
        messages: [
          { role: "system", content: "אתה מומחה AI. ענה בפירוט ובדיוק." },
          ...messages,
        ],
      }),
    }
  );

  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const json = await res.json();
  const text = json.choices?.[0]?.message?.content;
  if (!text) throw new Error("Groq: empty response");
  return text;
}

// ── 3. איסוף תשובה מלאה מ-Gemini ────────────────────────

async function fetchFromGemini(messages: ChatMessage[]): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`;

  const geminiMessages = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: geminiMessages,
      systemInstruction: {
        parts: [{ text: "אתה מומחה AI. ענה בפירוט ובדיוק." }],
      },
    }),
  });

  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const json = await res.json();
  const text =
    json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini: empty response");
  return text;
}

// ── 4. סינתזה: Gemini מאחד את 3 התשובות + מזרים ─────────

async function synthesizeAndStream(
  originalQuestion: string,
  expertAnswers: { source: string; answer: string }[],
  send: (text: string) => void
): Promise<void> {
  // בונים את הפרומפט לסינתזה
  const answersBlock = expertAnswers
    .map(
      (e, i) =>
        `### מומחה ${i + 1} — ${e.source}:\n${e.answer}`
    )
    .join("\n\n---\n\n");

  const synthesisPrompt = `אתה מנתח מומחה בדרגה עליונה.
קיבלת ${expertAnswers.length} תשובות שונות של מומחי AI לאותה שאלה.
עליך לנתח, לשלב ולסנן — ולייצר תשובה אחת סופית ומאוחדת.

**שאלת המשתמש המקורית:**
${originalQuestion}

**תשובות המומחים:**

${answersBlock}

**הנחיות לתשובה הסופית שלך:**
- התחל ישירות בתוכן — אל תסביר את תהליך האיחוד
- שלב את הנקודות הטובות ביותר מכל מומחה
- תקן סתירות ובחר בגרסה המדויקת ביותר
- הוסף תובנות משלך אם יש ערך
- ענה בשפה שבה נשאלה השאלה המקורית
- היה מקיף, ברור ומקצועי`;

  // קוראים ל-Gemini עם streaming
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?key=${process.env.GEMINI_API_KEY}&alt=sse`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: synthesisPrompt }] }],
      generationConfig: { maxOutputTokens: 2048 },
    }),
  });

  if (!res.ok) throw new Error(`Synthesis Gemini ${res.status}`);

  // קוראים את ה-stream ושולחים token-by-token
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
      const raw = line.slice(6).trim();
      try {
        const json = JSON.parse(raw);
        const text =
          json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) send(text);
      } catch {
        // שורה לא תקינה
      }
    }
  }
}

// ── Route Handler ────────────────────────────────────────

export async function POST(req: Request) {
  try {
    const { messages } = await req.json();

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return new Response(
        JSON.stringify({ error: "messages array required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // השאלה האחרונה של המשתמש — לפרומפט הסינתזה
    const lastUserMessage =
      [...messages].reverse().find((m: ChatMessage) => m.role === "user")
        ?.content ?? "";

    const sseHeaders = {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    };

    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();

        const send = (text: string) => {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ text })}\n\n`
            )
          );
        };

        const sendMeta = (meta: object) => {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ meta })}\n\n`
            )
          );
        };

        const close = () => {
          controller.enqueue(
            encoder.encode("data: [DONE]\n\n")
          );
          controller.close();
        };

        try {
          // ── שלב א: שליחה מקבילה ל-3 ספקים ────────────
          // שולח הודעה ל-Frontend שאנחנו אוספים תשובות
          sendMeta({ status: "gathering", providers: 3 });

          // Promise.allSettled — ממשיכים גם אם חלק נכשלו
          const [orResult, groqResult, geminiResult] =
            await Promise.allSettled([
              fetchFromOpenRouter(messages),
              fetchFromGroq(messages),
              fetchFromGemini(messages),
            ]);

          // ── שלב ב: איסוף התשובות שהצליחו ────────────
          const expertAnswers: { source: string; answer: string }[] = [];

          if (orResult.status === "fulfilled") {
            expertAnswers.push({
              source: "OpenRouter / Gemini Flash",
              answer: orResult.value,
            });
            console.log("✅ OpenRouter responded");
          } else {
            console.warn("⚠️ OpenRouter failed:", orResult.reason);
          }

          if (groqResult.status === "fulfilled") {
            expertAnswers.push({
              source: "Groq / LLaMA 3.3 70B",
              answer: groqResult.value,
            });
            console.log("✅ Groq responded");
          } else {
            console.warn("⚠️ Groq failed:", groqResult.reason);
          }

          if (geminiResult.status === "fulfilled") {
            expertAnswers.push({
              source: "Google AI / Gemini Flash",
              answer: geminiResult.value,
            });
            console.log("✅ Gemini responded");
          } else {
            console.warn("⚠️ Gemini failed:", geminiResult.reason);
          }

          // אם כולם נכשלו — שגיאה
          if (expertAnswers.length === 0) {
            send("❌ כל הספקים נכשלו. נסה שוב בעוד מספר שניות.");
            close();
            return;
          }

          // ── שלב ג: סינתזה + streaming ─────────────────
          sendMeta({
            status: "synthesizing",
            successCount: expertAnswers.length,
          });

          await synthesizeAndStream(
            lastUserMessage,
            expertAnswers,
            send
          );

          close();
        } catch (err) {
          console.error("Ensemble error:", err);
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: "שגיאה במצב מומחים" })}\n\n`
            )
          );
          controller.close();
        }
      },
    });

    return new Response(stream, { headers: sseHeaders });
  } catch (err) {
    console.error("Route error:", err);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
