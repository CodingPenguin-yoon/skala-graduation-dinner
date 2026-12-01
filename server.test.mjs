import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";

test("attendance persists, deduplicates retries and is visible only in an authenticated session", async t => {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "dinner-test-"));
  delete process.env.ADMIN_PASSWORD;
  process.env.PUBLIC_ORIGIN = "https://dinner.example.com";
  t.after(() => rmSync(process.env.DATA_DIR, { recursive: true, force: true }));
  let handler;
  t.mock.method(Server.prototype, "listen", function () {
    handler = this.listeners("request")[0];
    return this;
  });
  await import("./server.mjs?first");
  async function request(method, url, { data, headers = {} } = {}) {
    const req = Readable.from(data === undefined ? [] : [Buffer.from(data)]);
    Object.assign(req, { method, url, headers: { host: "dinner.example.com", ...headers }, socket: { remoteAddress: "127.0.0.1" } });
    const res = {
      headers: {},
      setHeader(key, value) { this.headers[key] = value; },
      writeHead(status, values) { this.status = status; Object.assign(this.headers, values); },
      end(content = "") { this.text = content.toString(); }
    };
    await handler(req, res);
    return res;
  }
  const key = randomBytes(24).toString("hex");
  const register = name => request("POST", "/api/rsvp", {
    data: JSON.stringify({ key, name }), headers: { "content-type": "application/json" }
  });
  assert.match((await request("GET", "/")).text, /참석 확정/);
  const poster = await request("HEAD", "/assets/before.jpg");
  assert.equal(poster.status, 200);
  assert.equal(poster.headers["Content-Type"], "image/jpeg");
  const video = await request("GET", "/assets/hello.mp4", { headers: { range: "bytes=0-15" } });
  assert.equal(video.status, 206);
  assert.match(video.headers["Content-Range"], /^bytes 0-15\//);
  assert.equal(video.headers["Content-Length"], 16);
  assert.equal((await register(" ")).status, 400);
  assert.deepEqual(JSON.parse((await register("테스트 손님")).text), { count: 1 });
  assert.deepEqual(JSON.parse((await register("손님<둘>")).text), { count: 1 });
  assert.deepEqual(JSON.parse((await request("GET", "/api/count")).text), { count: 1 });
  assert.doesNotMatch((await request("GET", "/check")).text, /손님/);
  assert.equal((await request("GET", "/data/admin-password")).status, 404);
  const login = (password, origin = process.env.PUBLIC_ORIGIN) => request("POST", "/check/login", {
    data: new URLSearchParams({ password }).toString(), headers: { "content-type": "application/x-www-form-urlencoded", origin }
  });
  assert.equal((await login("wrong")).status, 401);
  const password = readFileSync(join(process.env.DATA_DIR, "admin-password"), "utf8").trim();
  assert.equal((await login(password, "https://other.example")).status, 403);
  const success = await login(password);
  assert.equal(success.status, 303);
  assert.match(success.headers["Set-Cookie"], /HttpOnly; SameSite=Strict; Secure/);
  const headers = { cookie: success.headers["Set-Cookie"].split(";")[0] };
  assert.match((await request("GET", "/check", { headers })).text, /손님&lt;둘&gt;/);
  assert.equal((await request("POST", "/check/logout", { headers })).status, 303);
  assert.doesNotMatch((await request("GET", "/check", { headers })).text, /손님/);
  await import("./server.mjs?restart");
  assert.deepEqual(JSON.parse((await request("GET", "/api/count")).text), { count: 1 });
});
