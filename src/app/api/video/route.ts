// src/app/api/video/route.ts v6 — 3 paths + verbose logging

export const runtime = "nodejs";
export const maxDuration = 180;

// ── ENV check ─────────────────────────────────────────────

function checkEnv() {
  if (!process.env.FAL_API_KEY) {
    console.warn(
      "\n⚠️  [video/route] FAL_API_KEY not set.\n" +
      "   Will try Pollinations video, then animated frames fallback.\n" +
      "   For real video: https://fal.ai/dashboard ($20 free credits)\n"
    );
  } else {
    console.log("✅ [video/route] FAL_API_KEY present — using fal.ai Wan 2.5");
  }
}
checkEnv();

// ── Prompt enhancement ────────────────────────────────────

async function enhancePrompt(prompt: string): Promise<string> {
  if (!process.env.GROQ_API_KEY) return prompt;
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        max_tokens: 150,
        messages: [
          {
            role: "system",
            content: `Expert video prompt engineer. Convert to optimized English video prompt.
Add: smooth camera motion, cinematic lighting, explicit motion description.
Keep under 120 words. Respond with ONLY the prompt.`,
          },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) return prompt;
    return (await res.json()).choices?.[0]?.message?.content?.trim() || prompt;
  } catch {
    return prompt;
  }
}

// ── Path A: fal.ai Wan 2.5 (async polling) ───────────────

async function generateWithFalVideo(
  enhancedPrompt: string
): Promise<{ videoUrl: string; mimeType: string }> {
  if (!process.env.FAL_API_KEY) throw new Error("FAL_API_KEY not set");

  // Step 1: submit
  console.log("   📤 Submitting to fal.ai queue...");
  const submitRes = await fetch(
    "https://queue.fal.run/fal-ai/wan/v2.1/text-to-video",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Key ${process.env.FAL_API_KEY}`,
      },
      body: JSON.stringify({
        prompt: enhancedPrompt,
        num_frames: 49,
        resolution: "480p",
        aspect_ratio: "16:9",
        num_inference_steps: 30,
      }),
    }
  );

  if (!submitRes.ok) {
    const body = await submitRes.text();
    throw new Error(`fal.ai submit HTTP ${submitRes.status}: ${body.slice(0, 400)}`);
  }

  const submitJson = await submitRes.json();
  console.log("   📦 Submit response:", JSON.stringify(submitJson).slice(0, 200));

  const request_id = submitJson.request_id;
  if (!request_id) {
    throw new Error(
      `fal.ai: no request_id in submit response: ${JSON.stringify(submitJson).slice(0, 300)}`
    );
  }
  console.log(`   ✅ fal.ai request_id: ${request_id}`);

  // Step 2: polling
  const maxWait = 90_000;
  const pollInterval = 3_000;
  const startTime = Date.now();
  let pollCount = 0;

  while (Date.now() - startTime < maxWait) {
    await new Promise((r) => setTimeout(r, pollInterval));
    pollCount++;

    const statusRes = await fetch(
      `https://queue.fal.run/fal-ai/wan/v2.1/text-to-video/requests/${request_id}`,
      { headers: { Authorization: `Key ${process.env.FAL_API_KEY}` } }
    );

    if (!statusRes.ok) {
      console.warn(`   ⚠️  Poll ${pollCount} HTTP ${statusRes.status} — retrying...`);
      continue;
    }

    const status = await statusRes.json();
    console.log(`   📊 Poll ${pollCount}: status="${status.status}" elapsed=${Math.round((Date.now() - startTime)/1000)}s`);

    if (status.status === "COMPLETED") {
      const videoUrl = status.output?.video?.url;
      if (!videoUrl) {
        throw new Error(
          `fal.ai COMPLETED but no video URL. Output: ${JSON.stringify(status.output).slice(0, 400)}`
        );
      }
      console.log(`   ✅ fal.ai video ready: ${videoUrl.slice(0, 80)}`);
      return { videoUrl, mimeType: "video/mp4" };
    }

    if (status.status === "FAILED") {
      throw new Error(
        `fal.ai job FAILED: ${status.error ?? JSON.stringify(status).slice(0, 300)}`
      );
    }
  }

  throw new Error(`fal.ai timeout: job not completed after 90s (${pollCount} polls)`);
}

// ── Path B: Pollinations video ────────────────────────────

async function generatePollinationsVideo(
  enhancedPrompt: string
): Promise<{ videoBase64: string; mimeType: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);

  try {
    console.log("   📡 Calling gen.pollinations.ai/video...");
    const res = await fetch("https://gen.pollinations.ai/video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: enhancedPrompt,
        model: "wan-fast",
        duration: 4,
        width: 512,
        height: 288,
      }),
      signal: controller.signal,
    });

    console.log(
      `   📦 Pollinations video response: HTTP ${res.status}, ` +
      `content-type: ${res.headers.get("content-type")}`
    );

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Pollinations HTTP ${res.status}: ${body.slice(0, 300)}`);
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("video")) {
      // לפעמים Pollinations מחזיר HTML של שגיאה
      const body = await res.text();
      throw new Error(
        `Pollinations returned non-video content-type "${contentType}": ${body.slice(0, 200)}`
      );
    }

    const buffer = await res.arrayBuffer();
    console.log(`   📏 Response size: ${buffer.byteLength} bytes`);

    if (buffer.byteLength < 1000) {
      throw new Error(`Pollinations video too small (${buffer.byteLength} bytes) — likely error page`);
    }

    return {
      videoBase64: Buffer.from(buffer).toString("base64"),
      mimeType: contentType,
    };
  } finally {
    clearTimeout(timeout);
  }
}

// ── Path C: Animated frames ───────────────────────────────

function generateAnimatedFrames(enhancedPrompt: string, originalPrompt: string) {
  const variants = [
    `${enhancedPrompt}, opening scene`,
    `${enhancedPrompt}, mid scene, closer view`,
    `${enhancedPrompt}, dynamic action moment`,
    `${enhancedPrompt}, closing wide shot`,
  ];
  const frames = variants.map((v) => {
    const seed = Math.floor(Math.random() * 999999);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(v)}?width=768&height=432&model=flux&seed=${seed}&nologo=true`;
    return url;
  });
  console.log("   🖼️  Generated 4 frame URLs:", frames[0].slice(0, 80) + "...");
  return { frames, type: "frames" as const, originalPrompt, enhancedPrompt, source: "animated-frames" as const };
}

// ── Route Handler ─────────────────────────────────────────

export async function POST(req: Request) {
  try {
    const { prompt } = await req.json();
    if (!prompt?.trim()) {
      return Response.json({ error: "prompt required" }, { status: 400 });
    }

    console.log(`\n🎬 [video] Request: "${prompt.slice(0, 60)}"`);
    const enhancedPrompt = await enhancePrompt(prompt.trim());
    console.log(`   Enhanced: "${enhancedPrompt.slice(0, 80)}"`);

    // Path A: fal.ai
    if (process.env.FAL_API_KEY) {
      try {
        console.log("\n🟢 [video] Path A: fal.ai Wan 2.5...");
        const { videoUrl, mimeType } = await generateWithFalVideo(enhancedPrompt);
        return Response.json({
          type: "video", videoUrl, mimeType,
          originalPrompt: prompt, enhancedPrompt, source: "fal.ai",
        });
      } catch (e) {
        console.error(`   ❌ fal.ai failed: ${(e as Error).message}`);
      }
    } else {
      console.log("🔄 [video] No FAL_API_KEY — skipping Path A");
    }

    // Path B: Pollinations video
    try {
      console.log("\n🟡 [video] Path B: Pollinations gen video...");
      const { videoBase64, mimeType } = await generatePollinationsVideo(enhancedPrompt);
      console.log("   ✅ Pollinations video succeeded");
      return Response.json({
        type: "video", videoBase64, mimeType,
        originalPrompt: prompt, enhancedPrompt, source: "pollinations-video",
      });
    } catch (e) {
      console.error(`   ❌ Pollinations video failed: ${(e as Error).message}`);
    }

    // Path C: Animated frames
    console.log("\n🔵 [video] Path C: Animated frames fallback...");
    const frames = generateAnimatedFrames(enhancedPrompt, prompt.trim());
    console.log("   ✅ Animated frames generated");
    return Response.json(frames);

  } catch (err) {
    console.error("[video] Unexpected route error:", err);
    return Response.json({ error: "Failed to generate video" }, { status: 500 });
  }
}
