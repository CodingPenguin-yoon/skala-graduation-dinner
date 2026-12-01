import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { ensureSchema, openPool } from "./db.mjs";

const path = process.argv[2] || join(process.env.DATA_DIR || "data", "attendance.sqlite");
const source = new DatabaseSync(path, { readOnly: true });
const db = openPool();
try {
  const rows = source.prepare("SELECT registration_hash, name, created_at FROM guests").all();
  await ensureSchema(db);
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    let inserted = 0;
    for (const row of rows) {
      const result = await client.query(
        `INSERT INTO guests (registration_hash, name, created_at) VALUES ($1, $2, $3)
         ON CONFLICT (registration_hash) DO NOTHING`,
        [row.registration_hash, row.name, new Date(row.created_at)]
      );
      inserted += result.rowCount;
    }
    await client.query("COMMIT");
    console.log(`가져온 참석 응답 ${inserted}건 / 원본 ${rows.length}건`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
} finally {
  source.close();
  await db.end();
}
