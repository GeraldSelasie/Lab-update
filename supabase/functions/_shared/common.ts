export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
export function env(key: string) {
  const value = Deno.env.get(key);
  if (!value) throw new Error("Service configuration is incomplete");
  return value;
}
export async function mac(value: string) {
  const secret = Deno.env.get("GER_PIN_DERIVATION_SECRET") || env("SUPABASE_SERVICE_ROLE_KEY");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
  return Array.from(bytes, x => x.toString(16).padStart(2, "0")).join("");
}
export async function slot(bucket: string, limit: number, seconds: number) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(env("SUPABASE_URL") + "/rest/v1/rpc/ger_take_request_slot", {
    method: "POST", headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_bucket: await mac(bucket), p_limit: limit, p_seconds: seconds }),
  });
  if (!res.ok) throw new Error("Rate limiter unavailable");
  return await res.json() === true;
}
