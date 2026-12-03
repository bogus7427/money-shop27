import { Pool } from "pg";

let pool: Pool | undefined;

export function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured.");
    }

    pool = new Pool({
      connectionString,
      max: 5,
      ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined,
    });
  }

  return pool;
}
