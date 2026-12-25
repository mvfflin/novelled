import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

// Never replace a key that may already protect existing stories.
writeFileSync(".env", `NOVELLED_KEY=${randomBytes(32).toString("hex")}\n`, {
  flag: "wx",
  mode: 0o600,
});
console.log("Kunci lokal tersimpan di .env. Simpan cadangannya terpisah dari database.");
