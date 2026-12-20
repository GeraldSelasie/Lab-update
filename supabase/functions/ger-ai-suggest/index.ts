import { cors, env, reply, slot } from "../_shared/common.ts";

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const token = req.headers.get("Authorization") || "";
    const key = env("SUPABASE_ANON_KEY");
    const base = env("SUPABASE_URL");
    const headers = { apikey: key, Authorization: token };
    const userRes = await fetch(base + "/auth/v1/user", { headers });
    if (!userRes.ok) return reply({ error: "Sign in required" }, 401);
    const user = await userRes.json();
    const profile = await fetch(base + "/rest/v1/ger_profiles?id=eq." + user.id + "&select=role", { headers });
    const roles = await profile.json();
    if (!profile.ok || roles[0]?.role !== "admin") return reply({ error: "Admin access required" }, 403);
    if (!await slot("ai:" + user.id, 30, 3600)) return reply({ error: "Hourly limit reached" }, 429);
    const { text, consent } = await req.json();
    if (consent !== true) return reply({ error: "Consent is required for each request" }, 400);
    if (typeof text !== "string" || !text.trim() || text.length > 12000) return reply({ error: "Enter up to 12000 characters" }, 400);
    const result = await fetch("https://api.openai.com/v1/responses", {
      method: "POST", headers: { Authorization: "Bearer " + env("GER_OPENAI_API_KEY"), "Content-Type": "application/json" },
      body: JSON.stringify({ model: Deno.env.get("GER_OPENAI_MODEL") || "gpt-4.1-mini", store: false,
        instructions: "Suggest concise research management tasks from the supplied note. Return a short plain text list for human review. Do not execute actions.",
        input: text }),
    });
    if (!result.ok) return reply({ error: "AI service unavailable" }, 502);
    const body = await result.json();
    const textOut = (body.output || []).flatMap((item: any) => item.content || [])
      .filter((item: any) => item.type === "output_text").map((item: any) => item.text).join("\n");
    return reply({ suggestion: textOut });
  } catch { return reply({ error: "AI service is not configured or unavailable" }, 400); }
});
