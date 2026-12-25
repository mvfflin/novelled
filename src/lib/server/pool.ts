import pg from "pg";

export function createPool(connectionString: string | undefined) {
  if (!connectionString) throw new Error("DATABASE_URL belum disetel.");
  const url = new URL(connectionString);
  url.searchParams.set("sslmode", "verify-full");
  const pool = new pg.Pool({
    connectionString: url.href,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 8000,
    query_timeout: 10000,
    allowExitOnIdle: true,
  });
  pool.on("error", () => console.error("Koneksi PostgreSQL terputus."));
  return pool;
}
