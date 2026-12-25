import { getSecret } from "astro:env/server";
import { createPool } from "./pool";

let pool: ReturnType<typeof createPool> | undefined;
export function db() {
  return pool ??= createPool(getSecret("DATABASE_URL"));
}
