import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { once } from "node:events";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { promisify } from "node:util";
import pg from "pg";
import { registrationFlow } from "./test-support/registration.mjs";
import { organizerFlow } from "./test-support/organizer.mjs";

test("PostgreSQL RSVP, organizer login, restart and legacy import", { timeout: 60000 }, async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "테스트용 PostgreSQL의 TEST_DATABASE_URL을 설정하세요.");
  const schema = "test_dinner_" + randomBytes(10).toString("hex");
  const root = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await root.connect();
  t.after(() => root.end());
  await root.query('CREATE SCHEMA ' + schema);
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.searchParams.set("options", "-c search_path=" + schema);
  const dir = mkdtempSync(join(tmpdir(), "dinner-app-"));
  const password = randomBytes(20).toString("hex");
  const secret = join(dir, "secret");
  writeFileSync(secret, password + "\n");
  const env = { ...process.env, HOST: "127.0.0.1", PORT: "0", DATABASE_URL: url.href,
    DATA_DIR: dir, ADMIN_PASSWORD_FILE: secret, PUBLIC_ORIGIN: "" };
  delete env.ADMIN_PASSWORD;
  let app, base;
  async function stop() {
    if (!app || app.exitCode !== null || app.signalCode !== null) return;
    const ended = once(app, "exit");
    app.kill("SIGTERM");
    await ended;
  }
  // Release resources after the last backend process has stopped.
  async function start() {
    app = spawn(process.execPath, ["server.mjs"], { env, stdio: ["ignore", "pipe", "inherit"] });
    const lines = createInterface({ input: app.stdout });
    for await (const line of lines) {
      if (line.startsWith("Listening on ")) { base = line.slice("Listening on ".length); return; }
    }
    throw new Error("Test server exited before listening");
  }
  try {
    await start();
    const register = (name, fields = {}) => fetch(base + "/api/rsvp", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, ...fields }) });
    const count = () => fetch(base + "/api/count").then(r => r.json());
    const login = (value, origin = base) => fetch(base + "/check/login", { method: "POST", redirect: "manual",
      headers: { Origin: origin }, body: new URLSearchParams({ password: value }) });
    assert.match(await (await fetch(base)).text(), /참석 확정/);
    assert.equal((await fetch(base + "/assets/before.jpg", { method: "HEAD" })).headers.get("content-type"), "image/jpeg");
    const clip = await fetch(base + "/assets/hello.mp4", { headers: { Range: "bytes=0-15" } });
    assert.equal(clip.status, 206);
    assert.equal((await clip.arrayBuffer()).byteLength, 16);
    const roster = async () => (await root.query(`SELECT * FROM ${schema}.guests ORDER BY registration_hash`)).rows;
    await t.test("one browser can submit different names and retry without a key", () => registrationFlow(base, roster));
    const initial = await roster();
    assert.equal((await register(" ")).status, 400);
    assert.equal((await register("X".repeat(41))).status, 400);
    assert.equal((await register("bad\u0001name")).status, 400);
    assert.equal((await register(42)).status, 400);
    const first = await register("  손님<둘>  ");
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { count: initial.length + 1 });
    const firstRoster = await roster();
    const repeat = await register("손님<둘>");
    assert.equal(repeat.status, 200);
    assert.deepEqual(await repeat.json(), { count: initial.length + 1 });
    assert.deepEqual(await roster(), firstRoster);
    assert.doesNotMatch(await (await fetch(base + "/check")).text(), /손님/);
    assert.equal((await fetch(base + "/data/admin-password")).status, 404);
    assert.equal((await login("wrong")).status, 401);
    assert.equal((await login(password, "https://other.example")).status, 403);
    const success = await login(password);
    assert.equal(success.status, 303);
    const cookie = success.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    const headers = { Cookie: cookie.split(";")[0] };
    const adminPage = await (await fetch(base + "/check", { headers })).text();
    assert.match(adminPage, /손님&lt;둘&gt;/);
    const logout = body => fetch(base + "/check/logout", { method: "POST", headers, redirect: "manual", body });
    assert.equal((await logout(new URLSearchParams())).status, 403);
    const csrf = adminPage.match(/action="\/check\/logout">\s*<input type="hidden" name="csrf" value="([\w-]+)"/)[1];
    assert.equal((await logout(new URLSearchParams({ csrf }))).status, 303);
    assert.doesNotMatch(await (await fetch(base + "/check", { headers })).text(), /손님/);
    await stop();
    await start();
    assert.deepEqual(await count(), { count: firstRoster.length });

    const legacy = join(dir, "attendance.sqlite");
    const sqlite = new DatabaseSync(legacy);
    sqlite.exec("CREATE TABLE guests (registration_hash TEXT PRIMARY KEY, name TEXT, created_at INTEGER)");
    const legacyKey = randomBytes(24).toString("hex");
    const legacyHashes = [createHash("sha256").update(legacyKey).digest("hex"),
      randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
    const names = ["\u00a0이전 응답\t".normalize("NFD"), "\ufeff이전 응답\u3000", "\ufeff이전 응답\u3000"];
    const timestamp = 1796000123456;
    const legacyRows = legacyHashes.map((registration_hash, i) => ({ registration_hash,
      name: names[i], created_at: new Date(timestamp + i) }));
    for (const row of legacyRows) sqlite.prepare("INSERT INTO guests VALUES (?, ?, ?)")
      .run(row.registration_hash, row.name, row.created_at.getTime());
    sqlite.close();
    const migrate = () => promisify(execFile)(process.execPath, ["migrate-sqlite.mjs", legacy], { env });
    await migrate();
    await migrate();
    await stop();
    await start(); // Startup must tolerate an already populated, non-unique legacy roster.
    await t.test("all legacy namesakes and timestamps survive a normalized replay", async () => {
      const before = await roster();
      assert.equal(before.length, firstRoster.length + legacyRows.length);
      for (const row of [...firstRoster, ...legacyRows]) assert.deepEqual(before.find(r => r.registration_hash === row.registration_hash), row);
      for (const name of ["이전 응답", ...names]) {
        const response = await register(name);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { count: before.length });
      }
      assert.deepEqual(await roster(), before);
    });
    await t.test("concurrent normalized names all succeed and insert once", async () => {
      const before = await roster();
      const names = ["\u3000가나다\u00a0", "가나다".normalize("NFD")];
      const responses = await Promise.all(Array.from({ length: 16 }, (_, i) => register(names[i % 2])));
      for (const response of responses) {
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { count: before.length + 1 });
      }
      const after = await roster();
      assert.equal(after.length, before.length + 1);
      assert.equal(after.filter(r => r.name === "가나다").length, 1);
    });
    await t.test("retired payloads never rename or insert", async () => {
      const before = await roster();
      const key = legacyKey;
      for (const fields of [{ key }, { key, action: "rename", previousName: "이전 응답" }, { action: "rename" },
        { previousName: "손님<둘>" }, { key, action: "add" }]) {
        assert.equal((await register("새 손님", fields)).status, 400);
      }
      assert.deepEqual(await roster(), before);
    });
    await organizerFlow(t, { base, login, password, register, roster, legacyRows });
  } finally {
    await stop();
    await root.query("DROP SCHEMA " + schema + " CASCADE");
    rmSync(dir, { recursive: true, force: true });
  }
});
