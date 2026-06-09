// src/lib/webSearch.ts
// ─────────────────────────────────────────────────────────
// Live Web Search — שני מסלולות:
//   1. Tavily API  (1,000 חיפושים/חודש חינם, מפתח נדרש)
//   2. DuckDuckGo Instant Answers (חינם, ללא מפתח, מוגבל)
//
// הפונקציה מחזירה טקסט מובנה שמוזרק לפרומפט כ-Context
// ─────────────────────────────────────────────────────────

export interface SearchResult {
  title: string;
  url: string;
  content: string;
}

export interface SearchContext {
  results: SearchResult[];
  query: string;
  source: "tavily" | "duckduckgo" | "none";
  timestamp: string;
}

// ── זיהוי אם שאלה דורשת חיפוש ────────────────────────────
// מילות מפתח שמסמנות מידע בזמן אמת

const REALTIME_KEYWORDS = [
  // כלכלה
  "שער", "מחיר", "מניה", "בורסה", "דולר", "אירו", "ביטקוין", "קריפטו",
  "price", "stock", "exchange rate", "market", "crypto", "bitcoin",
  // חדשות
  "חדשות", "היום", "עכשיו", "אחרון", "עדכון", "מה קורה",
  "news", "today", "latest", "current", "now", "breaking",
  // מזג אוויר
  "מזג אוויר", "גשם", "טמפרטורה", "weather", "temperature",
  // ספורט
  "תוצאה", "משחק", "ניצח", "score", "match", "won", "game",
  // כללי
  "2024", "2025", "2026", "לאחרונה", "recently", "who is", "מי הוא",
];

export function needsWebSearch(query: string): boolean {
  const lower = query.toLowerCase();
  return REALTIME_KEYWORDS.some((kw) => lower.includes(kw.toLowerCase()));
}

// ── מסלול 1: Tavily ───────────────────────────────────────

async function searchWithTavily(query: string): Promise<SearchResult[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error("No Tavily key");

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query,
      search_depth: "basic",    // 1 קרדיט (לא 2)
      max_results: 5,
      include_answer: true,     // תשובה מסוכמת מ-Tavily עצמו
      include_raw_content: false,
    }),
  });

  if (!res.ok) throw new Error(`Tavily ${res.status}`);
  const json = await res.json();

  const results: SearchResult[] = [];

  // Tavily מחזיר answer מסוכם — מוסיפים אותו ראשון
  if (json.answer) {
    results.push({
      title: "סיכום Tavily",
      url: "",
      content: json.answer,
    });
  }

  // תוצאות מלאות
  for (const r of json.results ?? []) {
    results.push({
      title: r.title ?? "",
      url: r.url ?? "",
      content: r.content ?? "",
    });
  }

  return results;
}

// ── מסלול 2: DuckDuckGo Instant Answers ──────────────────
// API ציבורי, ללא מפתח — מחזיר abstract בלבד (לא תוצאות מלאות)

async function searchWithDuckDuckGo(query: string): Promise<SearchResult[]> {
  const encoded = encodeURIComponent(query);
  const url = `https://api.duckduckgo.com/?q=${encoded}&format=json&no_redirect=1&no_html=1&skip_disambig=1`;

  const res = await fetch(url, {
    headers: { "User-Agent": "AI-Platform/1.0" },
  });

  if (!res.ok) throw new Error(`DDG ${res.status}`);
  const json = await res.json();

  const results: SearchResult[] = [];

  if (json.AbstractText) {
    results.push({
      title: json.Heading ?? query,
      url: json.AbstractURL ?? "",
      content: json.AbstractText,
    });
  }

  // RelatedTopics — תוצאות נוספות
  for (const topic of (json.RelatedTopics ?? []).slice(0, 4)) {
    if (topic.Text) {
      results.push({
        title: topic.Text.slice(0, 60),
        url: topic.FirstURL ?? "",
        content: topic.Text,
      });
    }
  }

  return results;
}

// ── פונקציה ראשית ────────────────────────────────────────

export async function webSearch(query: string): Promise<SearchContext> {
  const timestamp = new Date().toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" });

  // מסלול 1: Tavily
  try {
    console.log("🔍 Searching Tavily:", query.slice(0, 60));
    const results = await searchWithTavily(query);
    return { results, query, source: "tavily", timestamp };
  } catch (e1) {
    console.warn("⚠️ Tavily failed:", (e1 as Error).message);
  }

  // מסלול 2: DuckDuckGo
  try {
    console.log("🦆 Searching DuckDuckGo:", query.slice(0, 60));
    const results = await searchWithDuckDuckGo(query);
    if (results.length > 0) {
      return { results, query, source: "duckduckgo", timestamp };
    }
  } catch (e2) {
    console.warn("⚠️ DuckDuckGo failed:", (e2 as Error).message);
  }

  // אין תוצאות
  return { results: [], query, source: "none", timestamp };
}

// ── בניית Context לפרומפט ────────────────────────────────
// ממיר את תוצאות החיפוש לטקסט שמוזרק למודל

export function buildSearchContext(ctx: SearchContext): string {
  if (ctx.results.length === 0) return "";

  const sourceLabel = ctx.source === "tavily" ? "Tavily Search" : "DuckDuckGo";
  const lines = [
    `[מידע עדכני מ-${sourceLabel} — ${ctx.timestamp}]`,
    `שאילתה: "${ctx.query}"`,
    "",
  ];

  for (const r of ctx.results.slice(0, 5)) {
    if (r.title) lines.push(`📌 ${r.title}`);
    if (r.url) lines.push(`   ${r.url}`);
    lines.push(`   ${r.content.slice(0, 400)}`);
    lines.push("");
  }

  lines.push("[סוף מידע מחיפוש — השתמש בו לצד הידע שלך לתשובה מדויקת]");
  return lines.join("\n");
}
