import pg from "pg";

export function openPool() {
  if (!process.env.DATABASE_URL && !process.env.PGDATABASE) {
    throw new Error("DATABASE_URL 또는 PGDATABASE를 설정하세요.");
  }
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
    max: 10
  });
  pool.on("error", error => console.error("PostgreSQL 연결 오류", error.code || error.name));
  return pool;
}

export async function ensureSchema(pool) {
  await pool.query(`BEGIN;
    SELECT pg_advisory_xact_lock(93285142);
    CREATE TABLE IF NOT EXISTS guests (
      registration_hash TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    COMMIT;`);
}
