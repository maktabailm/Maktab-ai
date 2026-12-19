// Cloudflare Pages Function: /api/chat
// Add provider API keys in Cloudflare Pages > Settings > Variables and Secrets.
// Required names: GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY.
const cors = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const json = (data, status=200) => new Response(JSON.stringify(data), { status, headers: cors });
export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const provider = body.provider;
    const model = String(body.model || "");
    const messages = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
    if (!["gemini","openai","anthropic"].includes(provider)) return json({error:"Choose a supported AI provider."},400);
    if (!messages.length) return json({error:"Write a message first."},400);
    const clean = messages.map(m=>({role:m.role==="assistant"?"assistant":"user",content:String(m.content||"").slice(0,12000)}));
    let response, payload, url, headers;
    if (provider === "gemini") {
      if (!env.GEMINI_API_KEY) return json({error:"Gemini is not connected yet. Add GEMINI_API_KEY in Cloudflare Pages → Settings → Variables and Secrets."},503);
      const contents = clean.map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]}));
      url = "https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(env.GEMINI_API_KEY);
      headers = {"Content-Type":"application/json"};
      payload = {contents, generationConfig:{temperature:0.7,maxOutputTokens:2048}};
    } else if (provider === "openai") {
      if (!env.OPENAI_API_KEY) return json({error:"OpenAI is not connected. Add OPENAI_API_KEY in Cloudflare Pages → Settings → Variables and Secrets."},503);
      url = "https://api.openai.com/v1/chat/completions";
      headers = {"Content-Type":"application/json","Authorization":"Bearer "+env.OPENAI_API_KEY};
      payload = {model, messages:clean, temperature:0.7, max_tokens:2048};
    } else {
      if (!env.ANTHROPIC_API_KEY) return json({error:"Claude is not connected. Add ANTHROPIC_API_KEY in Cloudflare Pages → Settings → Variables and Secrets."},503);
      url = "https://api.anthropic.com/v1/messages";
      headers = {"Content-Type":"application/json","x-api-key":env.ANTHROPIC_API_KEY,"anthropic-version":"2023-06-01"};
      payload = {model, max_tokens:2048, messages:clean.map(m=>({role:m.role,content:m.content}))};
    }
    response = await fetch(url,{method:"POST",headers,body:JSON.stringify(payload)});
    const data = await response.json();
    if (!response.ok) {
      const detail = data?.error?.message || data?.message || "The AI provider rejected the request.";
      return json({error:detail},response.status===429?429:502);
    }
    let reply = "";
    if (provider === "gemini") reply = data?.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("") || "";
    else if (provider === "openai") reply = data?.choices?.[0]?.message?.content || "";
    else reply = data?.content?.filter(p=>p.type==="text").map(p=>p.text).join("") || "";
    if (!reply) return json({error:"The provider returned an empty response. Try again."},502);
    return json({reply});
  } catch (error) {
    return json({error:"Server error: "+(error?.message||"Unknown error")},500);
  }
}