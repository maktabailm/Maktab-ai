// Vercel serverless function: POST /api/chat
// Configure API keys in Vercel Project Settings > Environment Variables.
const send = (res, status, data) => res.status(status).json(data);

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST for chat requests." });
  try {
    const body = req.body || {};
    const provider = body.provider;
    const model = String(body.model || "");
    const messages = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
    if (!["gemini", "openai", "anthropic"].includes(provider)) return send(res, 400, { error: "Choose a supported AI provider." });
    if (!messages.length) return send(res, 400, { error: "Write a message first." });
    const clean = messages.map(m => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content || "").slice(0, 12000)
    }));

    let url, headers, payload;
    if (provider === "gemini") {
      if (!process.env.GEMINI_API_KEY) return send(res, 503, { error: "Gemini is not connected. Add GEMINI_API_KEY in Vercel Environment Variables." });
      const contents = clean.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
      url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model || "gemini-3.5-flash-lite") + ":generateContent?key=" + encodeURIComponent(process.env.GEMINI_API_KEY);
      headers = { "Content-Type": "application/json" };
      payload = { contents, generationConfig: { temperature: 0.7, maxOutputTokens: 2048 } };
    } else if (provider === "openai") {
      if (!process.env.OPENAI_API_KEY) return send(res, 503, { error: "OpenAI is not connected. Add OPENAI_API_KEY in Vercel Environment Variables." });
      url = "https://api.openai.com/v1/chat/completions";
      headers = { "Content-Type": "application/json", Authorization: "Bearer " + process.env.OPENAI_API_KEY };
      payload = { model: model || "gpt-4.1-mini", messages: clean, temperature: 0.7, max_tokens: 2048 };
    } else {
      if (!process.env.ANTHROPIC_API_KEY) return send(res, 503, { error: "Claude is not connected. Add ANTHROPIC_API_KEY in Vercel Environment Variables." });
      url = "https://api.anthropic.com/v1/messages";
      headers = { "Content-Type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" };
      payload = { model: model || "claude-3-5-haiku-latest", max_tokens: 2048, messages: clean };
    }

    const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload) });
    const data = await response.json();
    if (!response.ok) {
      const detail = data?.error?.message || data?.message || "The AI provider rejected the request.";
      return send(res, response.status === 429 ? 429 : 502, { error: detail });
    }
    let reply = "";
    if (provider === "gemini") reply = data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
    else if (provider === "openai") reply = data?.choices?.[0]?.message?.content || "";
    else reply = data?.content?.filter(p => p.type === "text").map(p => p.text).join("") || "";
    if (!reply) return send(res, 502, { error: "The provider returned an empty response. Try again." });
    return send(res, 200, { reply });
  } catch (error) {
    return send(res, 500, { error: "Server error: " + (error?.message || "Unknown error") });
  }
}
