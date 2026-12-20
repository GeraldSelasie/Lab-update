import { cors, env, mac, reply, slot } from "../_shared/common.ts";

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 1024) return reply({ error: "Invalid request" }, 400);
    const { username, pin, action } = JSON.parse(raw);
    const name = String(username || "").trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(name) || !/^\d{6}$/.test(String(pin)) || !["login","register"].includes(action))
      return reply({ error: "Use a username and six digit PIN" }, 400);
    const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!await slot("ip:" + ip, 40, 900) || !await slot("user:" + name, 10, 900) ||
        (action === "register" && !await slot("register:" + ip, 5, 3600)))
      return reply({ error: "Too many attempts. Try again later." }, 429);
    const email = (await mac("email:" + name)).slice(0, 48) + "@pin.invalid";
    const password = await mac("password:" + name + ":" + pin);
    const url = env("SUPABASE_URL");
    const service = env("SUPABASE_SERVICE_ROLE_KEY");
    if (action === "register") {
      const created = await fetch(url + "/auth/v1/admin/users", {
        method: "POST", headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, email_confirm: true }),
      });
      if (!created.ok) return reply({ error: "Username unavailable or registration failed" }, 400);
    }
    const login = await fetch(url + "/auth/v1/token?grant_type=password", {
      method: "POST", headers: { apikey: env("SUPABASE_ANON_KEY"), "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!login.ok) return reply({ error: "Invalid username or PIN" }, 401);
    const session = await login.json();
    return reply({ access_token: session.access_token, refresh_token: session.refresh_token, user: session.user });
  } catch {
    return reply({ error: "Unable to sign in right now" }, 400);
  }
});
