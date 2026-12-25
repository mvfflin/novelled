import { readFile } from "node:fs/promises";
import { createPool } from "../src/lib/server/pool.ts";

const pool = createPool(process.env.DATABASE_URL);
try {
  if (process.argv.includes("--check")) {
    const columns = await pool.query(`SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'novelled' AND table_name IN ('accounts', 'stories')`);
    const fields = new Set(columns.rows.map(row => row.table_name + "." + row.column_name));
    if (!fields.has("accounts.next_submission_at") || !fields.has("stories.summary") || !fields.has("stories.payload"))
      throw new Error("Skema belum lengkap.");
    console.log("Tabel accounts dan stories serta batas kiriman mingguan siap.");
  } else {
    await pool.query(await readFile(new URL("./schema.sql", import.meta.url), "utf8"));
    console.log("Skema PostgreSQL Novelled siap.");
  }
} catch (error) {
  console.error("Pemeriksaan skema gagal.", error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await pool.end();
}
