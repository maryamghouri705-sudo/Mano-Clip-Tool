// Cloudflare Pages Function: keeps the Groq API key on the server.
export async function onRequestPost({ request, env }) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  };
  if (!env.GROQ_API_KEY) {
    return new Response(JSON.stringify({ error: "AI service is not connected yet. Add GROQ_API_KEY in Cloudflare Pages settings." }), { status: 503, headers });
  }
  let body;
  try { body = await request.json(); } catch {
    return new Response(JSON.stringify({ error: "Invalid request." }), { status: 400, headers });
  }
  const candidates = Array.isArray(body.candidates) ? body.candidates : [];
  if (!candidates.length || candidates.length > 12) {
    return new Response(JSON.stringify({ error: "Send between 1 and 12 transcript candidates." }), { status: 400, headers });
  }
  const safeCandidates = candidates.map((c, index) => ({
    index,
    startSec: Math.max(0, Number(c.startSec) || 0),
    transcript: String(c.transcript || "").slice(0, 1800),
    heuristicScore: Math.max(0, Math.min(100, Number(c.score) || 0))
  })).filter(c => c.transcript.trim().length >= 12);
  if (!safeCandidates.length) {
    return new Response(JSON.stringify({ ranked: [] }), { status: 200, headers });
  }
  try {
    const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "authorization": "Bearer " + env.GROQ_API_KEY,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-20b",
        temperature: 0.15,
        max_completion_tokens: 1200,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "You are an expert short-form video editor. Rank transcript excerpts for their potential as engaging standalone social video clips. Prefer a clear opening hook, curiosity, emotional or practical value, specificity, a coherent thought, and a satisfying payoff. Penalize greetings, contextless fragments, repetition, ads, and sentences that need missing context. Do not claim guaranteed virality. Return ONLY valid JSON: {\"ranked\":[{\"index\":0,\"score\":0-100,\"hook\":\"short accurate hook, max 100 chars\",\"reason\":\"brief reason, max 140 chars\"}]}. Include each supplied index exactly once. Never invent words not present in the transcript."
          },
          {
            role: "user",
            content: JSON.stringify({ candidates: safeCandidates })
          }
        ]
      })
    });
    const raw = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return new Response(JSON.stringify({ error: raw?.error?.message || "The free AI service is temporarily unavailable." }), { status: upstream.status === 429 ? 429 : 502, headers });
    }
    const content = raw?.choices?.[0]?.message?.content || "";
    let parsed;
    try { parsed = JSON.parse(content); } catch {
      const match = content.match(/\{[\s\S]*\}/);
      if (!match) throw new Error("AI returned an unreadable ranking.");
      parsed = JSON.parse(match[0]);
    }
    const allowed = new Set(safeCandidates.map(c => c.index));
    const ranked = (Array.isArray(parsed.ranked) ? parsed.ranked : [])
      .filter(item => allowed.has(Number(item.index)))
      .map(item => ({
        index: Number(item.index),
        score: Math.max(0, Math.min(100, Number(item.score) || 0)),
        hook: String(item.hook || "").slice(0, 100),
        reason: String(item.reason || "").slice(0, 140)
      }));
    return new Response(JSON.stringify({ ranked }), { status: 200, headers });
  } catch (error) {
    return new Response(JSON.stringify({ error: error?.message || "AI ranking failed." }), { status: 502, headers });
  }
}
