import { randomBytes } from "node:crypto";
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

// btrim defaults to ASCII space. Match JavaScript trim() for older, untrimmed rows too.
const trimChars = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";

async function serializedWrite(db, write) {
  const client = await db.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    // Serialize writers across replicas without adding a unique constraint to legacy namesakes.
    await client.query("LOCK TABLE guests IN SHARE ROW EXCLUSIVE MODE");
    const result = await write(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Both writers check the same normalized key while holding the same table lock.
async function nameExists(client, name, exceptId = null) {
  const { rowCount } = await client.query(`SELECT 1 FROM guests
    WHERE normalize(btrim(name, $2), NFC) COLLATE "C" = $1
      AND ($3::text IS NULL OR registration_hash <> $3) LIMIT 1`, [name, trimChars, exceptId]);
  return rowCount !== 0;
}

export function saveRsvp(db, name) {
  return serializedWrite(db, async client => {
    if (!await nameExists(client, name)) {
      await client.query("INSERT INTO guests (registration_hash, name) VALUES ($1, $2)",
        [randomBytes(32).toString("hex"), name]);
    }
    return (await client.query("SELECT COUNT(*)::int AS count FROM guests")).rows[0];
  });
}

// xmin changes on every committed update, even if the name changes back (ABA).
const guestColumns = "registration_hash AS id, xmin::text AS version, name, created_at";
export async function listGuests(db) {
  return (await db.query(`SELECT ${guestColumns} FROM guests ORDER BY created_at DESC, registration_hash`)).rows;
}

export async function guestAtVersion(db, id, version) {
  return (await db.query(`SELECT ${guestColumns} FROM guests WHERE registration_hash = $1 AND xmin::text = $2`,
    [id, version])).rows[0];
}

export function renameGuest(db, id, version, name) {
  return serializedWrite(db, async client => {
    const guest = await guestAtVersion(client, id, version);
    if (!guest) return "stale";
    if (guest.name === name) return "ok";
    if (await nameExists(client, name, id)) return "duplicate";
    await client.query("UPDATE guests SET name = $2 WHERE registration_hash = $1", [id, name]);
    return "ok";
  });
}

export async function deleteGuest(db, id, version) {
  const result = await db.query("DELETE FROM guests WHERE registration_hash = $1 AND xmin::text = $2", [id, version]);
  return result.rowCount === 1;
}
