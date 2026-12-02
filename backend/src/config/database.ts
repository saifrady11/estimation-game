import { Pool } from "pg";

if (!process.env.DATABASE_URL) {
  console.warn("DATABASE_URL is not configured; database requests will fail until it is added.");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
});
