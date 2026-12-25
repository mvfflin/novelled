import { getSecret } from "astro:env/server";

export async function redis(command: "SET" | "GET" | "GETDEL" | "DEL", key: string, ...args: (string | number)[]) {
  const url = getSecret("UPSTASH_REDIS_REST_URL");
  const token = getSecret("UPSTASH_REDIS_REST_TOKEN");
  if (!url || !token || !url.startsWith("https://")) throw new Error("Konfigurasi Redis tidak lengkap.");
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify([command, `novelled:v1:${key}`, ...args]),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Redis tidak tersedia.");
  const data = await response.json();
  if (data.error || !("result" in data) || (command === "SET" && data.result !== "OK"))
    throw new Error("Perintah Redis gagal.");
  return data.result as string | number | null;
}
