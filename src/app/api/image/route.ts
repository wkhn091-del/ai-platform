// src/app/api/image/route.ts v6 — fal.ai + Pollinations fallback + verbose logging

export const runtime = "nodejs";

// ── ENV check ─────────────────────────────────────────────

function checkEnv() {
  if (!process.env.FAL_API_KEY) {
    console.warn(
      "\n⚠️  [image/route] FAL_API_KEY not set.\n" +
      "   Image quality will use Pollinations (free fallback).\n" +
      "   Get $20 free credits at: https://fal.ai/dashboard\n"
    );
  } else {
    console.log("✅ [image/route] FAL_API_KEY present — using fal.ai Flux Schnell");
  }
  if (!process.env.GROQ_API_KEY) {
    console.warn("⚠️  [image/route] GROQ_API_KEY not set — prompt enhancement disabled");
  }
}
checkEnv();

// ── Prompt enhancement ────────────────────────────────────

async function enhancePrompt(prompt: string): Promise<string> {
  if (!process.env.GROQ_API_KEY) {
    console.log("   ℹ️  Skipping prompt enhancement (no GROQ_API_KEY)");
    return prompt;
  }
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        max_tokens: 200,
        messages: [
          {
            role: "system",
            content: `You are an expert image prompt engineer for Flux image models.
Convert the user's request into an optimized English prompt.
- Always respond in English only
- Add: lighting, composition, style, quality descriptors
- Add: "highly detailed, professional photography, 8k, sharp focus"
- Keep under 150 words
- Respond with ONLY the enhanced prompt`,
          },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) {
      console.error(`   ❌ Groq prompt enhancement HTTP ${res.status}: ${await res.text()}`);
      return prompt;
    }
    const json = await res.json();
    const enhanced = json.choices?.[0]?.message?.content?.trim();
    if (!enhanced) {
      console.warn("   ⚠️  Groq returned empty enhancement — using original");
      return prompt;
    }
    console.log(`   ✅ Prompt enhanced (${enhanced.length} chars)`);
    return enhanced;
  } catch (e) {
    console.error("   ❌ Prompt enhancement error:", e);
    return prompt;
  }
}

// ── fal.ai Flux Schnell ───────────────────────────────────

async function generateWithFal(
  enhancedPrompt: string, width: number, height: number
): Promise<string> {
  if (!process.env.FAL_API_KEY) throw new Error("FAL_API_KEY not set");

  console.log("   ⚡ Calling fal.ai API...");
  const res = await fetch("https://fal.run/fal-ai/flux/schnell", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Key ${process.env.FAL_API_KEY}`,
    },
    body: JSON.stringify({
      prompt: enhancedPrompt,
      image_size: { width, height },
      num_inference_steps: 4,
      num_images: 1,
      enable_safety_checker: true,
      output_format: "jpeg",
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`fal.ai HTTP ${res.status}: ${body.slice(0, 400)}`);
  }

  const json = await res.json();
  console.log("   📦 fal.ai response keys:", Object.keys(json).join(", "));

  const imageUrl = json.images?.[0]?.url;
  if (!imageUrl) {
    throw new Error(
      `fal.ai: no image URL in response. Full response: ${JSON.stringify(json).slice(0, 400)}`
    );
  }
  return imageUrl;
}

// ── Pollinations fallback ─────────────────────────────────

function generatePollinationsUrl(prompt: string, width: number, height: number): string {
  const seed = Math.floor(Math.random() * 999999);
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?width=${width}&height=${height}&model=flux&seed=${seed}&nologo=true`;
  console.log("   🔗 Pollinations URL:", url.slice(0, 100) + "...");
  return url;
}

// ── Route Handler ─────────────────────────────────────────

export async function POST(req: Request) {
  try {
    const { prompt, width = 1024, height = 1024 } = await req.json();

    if (!prompt?.trim()) {
      return Response.json({ error: "prompt required" }, { status: 400 });
    }

    console.log(`\n🎨 [image] Request: "${prompt.slice(0, 60)}"`);

    const enhancedPrompt = await enhancePrompt(prompt.trim());

    // Path A: fal.ai
    if (process.env.FAL_API_KEY) {
      try {
        console.log("\n🟢 [image] Trying fal.ai Flux Schnell...");
        const imageUrl = await generateWithFal(enhancedPrompt, width, height);
        console.log("   ✅ fal.ai succeeded:", imageUrl.slice(0, 80));
        return Response.json({
          imageUrl, originalPrompt: prompt, enhancedPrompt,
          width, height, model: "flux-schnell", source: "fal.ai",
        });
      } catch (e) {
        console.error(`   ❌ fal.ai failed: ${(e as Error).message}`);
        console.error("   → Falling back to Pollinations...");
      }
    } else {
      console.log("🔄 [image] No FAL_API_KEY — using Pollinations directly");
    }

    // Path B: Pollinations
    const imageUrl = generatePollinationsUrl(enhancedPrompt, width, height);
    console.log("   ✅ Pollinations URL generated");
    return Response.json({
      imageUrl, originalPrompt: prompt, enhancedPrompt,
      width, height, model: "pollinations-flux", source: "pollinations",
    });

  } catch (err) {
    console.error("[image] Unexpected route error:", err);
    return Response.json({ error: "Failed to generate image" }, { status: 500 });
  }
}
