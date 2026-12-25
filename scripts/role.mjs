import { createPool } from "../src/lib/server/pool.ts";

const [name, role] = process.argv.slice(2);
if (!name || !["member", "admin", "owner", "moderator"].includes(role)) {
  console.error("Gunakan npm run role -- NAMA member|admin|owner|moderator");
  process.exit(1);
}
const pool = createPool(process.env.DATABASE_URL);
const result = await pool.query("UPDATE novelled.accounts SET role = $1 WHERE name = $2", [role, name]);
await pool.end();
if (!result.rowCount) {
  console.error("Nama pengguna belum terdaftar di database ini.");
  process.exit(1);
}
console.log(`Peran ${name} sekarang ${role}.`);
