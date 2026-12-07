import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { promisify } from "node:util";
import pg from "pg";
import { sharedDeviceFlow } from "./test-support/shared-device.mjs";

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
    const key = randomBytes(24).toString("hex");
    const register = (name, fields = {}) => fetch(base + "/api/rsvp", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, name, ...fields }) });
    const count = () => fetch(base + "/api/count").then(r => r.json());
    const login = (value, origin = base) => fetch(base + "/check/login", { method: "POST", redirect: "manual",
      headers: { Origin: origin }, body: new URLSearchParams({ password: value }) });
    assert.match(await (await fetch(base)).text(), /참석 확정/);
    assert.equal((await fetch(base + "/assets/before.jpg", { method: "HEAD" })).headers.get("content-type"), "image/jpeg");
    const clip = await fetch(base + "/assets/hello.mp4", { headers: { Range: "bytes=0-15" } });
    assert.equal(clip.status, 206);
    assert.equal((await clip.arrayBuffer()).byteLength, 16);
    assert.equal((await register(" ")).status, 400);
    const first = await Promise.all([register("손님"), register("손님")]);
    assert.ok(first.every(r => r.status === 200));
    await t.test("registration never implicitly renames; only a matching explicit correction can", async () => {
      const roster = async () => (await root.query(`SELECT * FROM ${schema}.guests`)).rows;
      const before = await roster();
      assert.equal((await register("새 손님")).status, 409);
      assert.equal((await register("새 손님", { action: null })).status, 400);
      const rename = { action: "rename", previousName: "손님" };
      assert.equal((await register("새 손님", { ...rename, previousName: "다른 이름" })).status, 409);
      assert.equal((await register("새 손님", { ...rename, key: randomBytes(24).toString("hex") })).status, 409);
      assert.deepEqual(await roster(), before);
      for (let i = 0; i < 2; i++) {
        assert.deepEqual(await (await register("손님<둘>", rename)).json(), { count: 1 });
      }
      assert.deepEqual(await roster(), [{ ...before[0], name: "손님<둘>" }]);
    });
    assert.deepEqual(await count(), { count: 1 });
    assert.doesNotMatch(await (await fetch(base + "/check")).text(), /손님/);
    assert.equal((await fetch(base + "/data/admin-password")).status, 404);
    assert.equal((await login("wrong")).status, 401);
    assert.equal((await login(password, "https://other.example")).status, 403);
    const success = await login(password);
    assert.equal(success.status, 303);
    const cookie = success.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    const headers = { Cookie: cookie.split(";")[0] };
    assert.match(await (await fetch(base + "/check", { headers })).text(), /손님&lt;둘&gt;/);
    await fetch(base + "/check/logout", { method: "POST", headers, redirect: "manual" });
    assert.doesNotMatch(await (await fetch(base + "/check", { headers })).text(), /손님/);
    await stop();
    await start();
    assert.deepEqual(await count(), { count: 1 });

    const legacy = join(dir, "attendance.sqlite");
    const sqlite = new DatabaseSync(legacy);
    sqlite.exec("CREATE TABLE guests (registration_hash TEXT PRIMARY KEY, name TEXT, created_at INTEGER)");
    const hash = randomBytes(32).toString("hex");
    const timestamp = 1796000123456;
    sqlite.prepare("INSERT INTO guests VALUES (?, ?, ?)").run(hash, "이전 응답", timestamp);
    sqlite.close();
    const migrate = () => promisify(execFile)(process.execPath, ["migrate-sqlite.mjs", legacy], { env });
    await migrate();
    await migrate();
    assert.deepEqual(await count(), { count: 2 });
    const result = await root.query("SELECT name, created_at FROM " + schema + ".guests WHERE registration_hash=$1", [hash]);
    assert.equal(result.rows[0].name, "이전 응답");
    assert.equal(result.rows[0].created_at.getTime(), timestamp);

    await t.test("competing names on one fresh key cannot replace each other", async () => {
      const shared = { key: randomBytes(24).toString("hex") };
      const results = await Promise.all([register("A", shared), register("B", shared)]);
      assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    });
    await t.test("shared browser: legacy key, explicit rename, add and lost response", async () => {
      await sharedDeviceFlow(base, key);
      const { rows } = await root.query(`SELECT name FROM ${schema}.guests`);
      const names = rows.map(row => row.name);
      assert.equal(names.length, 6);
      assert.deepEqual(names.filter(name => name !== "A" && name !== "B").sort(),
        ["기존 손님", "다른 탭", "새 손님", "새 손님", "이전 응답"].sort());
    });
  } finally {
    await stop();
    await root.query("DROP SCHEMA " + schema + " CASCADE");
    rmSync(dir, { recursive: true, force: true });
  }
});
