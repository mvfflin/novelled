export async function send(url: string, data: object, timeout = 20000) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(timeout),
  }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok || !result) throw new Error(result?.error || "Periksa koneksi Anda lalu coba lagi.");
  return result;
}
