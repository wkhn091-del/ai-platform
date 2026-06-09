# AI Platform v8

## פיצ'רים
- 💬 צ'אט עם AI (Groq → OpenRouter → Gemini fallback)
- ✦ Ensemble AI (3 מומחים במקביל + סינתזה)
- 🎨 יצירת תמונות (fal.ai Flux / Pollinations)
- 🎬 יצירת וידאו (fal.ai Wan 2.5 / Pollinations)
- 📎 העלאת תמונות + Vision AI
- 🌐 Web Search בזמן אמת (Tavily)
- 💾 היסטוריית שיחות (localStorage)
- 📱 Mobile-first responsive

## הרצה מקומית
```bash
npm install
cp .env.local.example .env.local
# הכנס מפתחות ב-.env.local
npm run dev
```

## Deploy ל-Vercel
```bash
# 1. העלה ל-GitHub
git init && git add . && git commit -m "AI Platform v8"
git remote add origin https://github.com/USERNAME/ai-platform.git
git push -u origin main

# 2. חבר ל-Vercel: vercel.com → Import → ai-platform
# 3. הוסף Environment Variables (ראה .env.local.example)
# 4. Deploy
```

## Environment Variables ל-Vercel
| שם | מקור |
|----|------|
| GROQ_API_KEY | console.groq.com |
| OPENROUTER_API_KEY | openrouter.ai/keys |
| GEMINI_API_KEY | aistudio.google.com |
| TAVILY_API_KEY | app.tavily.com |
| FAL_API_KEY | fal.ai/dashboard |
