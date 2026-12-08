import { createServer } from "node:http";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { readAdminPassword } from "./admin-password.mjs";
import { deleteGuest, ensureSchema, guestAtVersion, listGuests, openPool, renameGuest, saveRsvp } from "./db.mjs";
import { checkPage, deletePage, errorPage, loginPage } from "./check.mjs";

const digest = value => createHash("sha256").update(value).digest();
const passwordHash = digest(readAdminPassword());
const origin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN).origin : null;
const secure = origin?.startsWith("https://") ? "; Secure" : "";
const invitation = readFileSync(new URL("./dist/index.html", import.meta.url));
const assetsDir = new URL("./dist/assets/", import.meta.url);
const media = new Map();
for (const name of readdirSync(assetsDir)) {
  if (!/^[a-z0-9-]+\.(jpg|mp4)$/.test(name)) continue;
  media.set("/assets/" + name, {
    data: readFileSync(new URL(name, assetsDir)),
    type: name.endsWith(".mp4") ? "video/mp4" : "image/jpeg"
  });
}

function serveMedia(req, res, { data, type }) {
  const headers = { "Accept-Ranges": "bytes", "Content-Type": type, "Cache-Control": "public, max-age=600" };
  let start = 0, end = data.length - 1;
  if (req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, data.length - Number(match[2]));
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
    } else {
      start = data.length;
    }
    if (start > end) {
      res.writeHead(416, { ...headers, "Content-Range": "bytes */" + data.length });
      return res.end();
    }
    headers["Content-Range"] = `bytes ${start}-${end}/${data.length}`;
  }
  headers["Content-Length"] = end - start + 1;
  res.writeHead(req.headers.range ? 206 : 200, headers);
  res.end(req.method === "HEAD" ? undefined : data.subarray(start, end + 1));
}
const db = openPool();
await ensureSchema(db);
async function attendanceCount() {
  const { rows } = await db.query("SELECT COUNT(*)::int AS count FROM guests");
  return rows[0];
}
function guestName(value) {
  const name = typeof value === "string" ? value.trim().normalize("NFC") : "";
  return name.length <= 40 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(name) ? name : "";
}

const sessions = new Map();
const adminActions = new Map([
  ["/check/rename", "rename"], ["/check/delete-preview", "delete-preview"],
  ["/check/delete", "delete"], ["/check/logout", "logout"]
]);
// The server signs each form for one session, action and row version. Only a
// successful preview issues a delete proof; the session cookie is never echoed.
const formSigningKey = randomBytes(32);
function csrfProof(token, action, id = "", version = "") {
  return createHmac("sha256", formSigningKey).update(JSON.stringify([token, action, id, version])).digest("base64url");
}
const limits = new Map();
const sessionAge = 8 * 60 * 60;
const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, until] of sessions) if (until <= now) sessions.delete(key);
  for (const [key, item] of limits) if (item.until <= now) limits.delete(key);
}, 60000);
cleanup.unref();

function limited(key, maximum, interval) {
  let item = limits.get(key);
  if (!item || item.until <= Date.now()) {
    item = { hits: 0, until: Date.now() + interval };
    limits.set(key, item);
  }
  return ++item.hits > maximum;
}
function sessionCookie(value, age) {
  return `dinner_admin=${value}; Path=/check; Max-Age=${age}; HttpOnly; SameSite=Strict${secure}`;
}
async function body(req, type) {
  if (req.headers["content-type"]?.split(";")[0] !== type) throw { status: 415 };
  const chunks = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 4096) throw { status: 413 };
    chunks.push(part);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  const send = (status, type, content) => {
    res.writeHead(status, { "Content-Type": type + "; charset=utf-8" });
    res.end(content);
  };
  const json = (status, obj) => send(status, "application/json", JSON.stringify(obj));
  const html = (status, content) => send(status, "text/html", content);
  const redirect = () => { res.writeHead(303, { Location: "/check" }); res.end(); };
  try {
    const host = req.headers.host;
    const path = (req.url || "/").split("?")[0];
    const method = req.method;
    if (method === "POST" && req.headers.origin &&
        req.headers.origin !== (origin || "http://" + host)) return json(403, { error: "origin" });
    if ((method === "GET" || method === "HEAD") && media.has(path)) return serveMedia(req, res, media.get(path));
    if (method === "GET" && path === "/") return html(200, invitation);
    if (method === "GET" && path === "/api/count") return json(200, await attendanceCount());
    const ip = req.socket.remoteAddress || "";
    if (method === "POST" && path === "/api/rsvp") {
      const payload = JSON.parse(await body(req, "application/json"));
      const name = guestName(payload?.name);
      if (!name || Object.keys(payload).some(field => field !== "name")) return json(400, { error: "invalid_rsvp" });
      if (limited("rsvp:" + ip, 150, 60000)) return json(429, { error: "rate_limit" });
      return json(200, await saveRsvp(db, name));
    }
    const token = (req.headers.cookie || "").match(/(?:^|;\s*)dinner_admin=([A-Za-z0-9_-]+)(?:;|$)/)?.[1];
    if (method === "GET" && (path === "/check" || path === "/check/")) {
      const loggedIn = (sessions.get(token) || 0) > Date.now();
      if (!loggedIn) return html(200, loginPage());
      return html(200, checkPage(await listGuests(db), csrfProof.bind(null, token)));
    }
    if (method === "POST" && path === "/check/login") {
      if (limited("login:" + ip, 10, 15 * 60000)) return html(429, loginPage("시도가 많습니다. 15분 뒤 다시 시도해 주세요."));
      const form = new URLSearchParams(await body(req, "application/x-www-form-urlencoded"));
      if (!timingSafeEqual(digest(form.get("password") || ""), passwordHash))
        return html(401, loginPage("비밀번호를 확인해 주세요."));
      limits.delete("login:" + ip);
      sessions.delete(token);
      const next = randomBytes(32).toString("base64url");
      sessions.set(next, Date.now() + sessionAge * 1000);
      res.setHeader("Set-Cookie", sessionCookie(next, sessionAge));
      return redirect();
    }
    const action = adminActions.get(path);
    if (method === "POST" && action) {
      const form = new URLSearchParams(await body(req, "application/x-www-form-urlencoded"));
      if (!(sessions.get(token) > Date.now())) return html(401, loginPage("다시 로그인해 주세요."));
      const id = form.get("id") ?? "", version = form.get("version") ?? "";
      if (!timingSafeEqual(digest(form.get("csrf") || ""), digest(csrfProof(token, action, id, version)))) {
        return html(403, errorPage("요청을 확인할 수 없습니다. 명단을 다시 열어 주세요."));
      }
      const keys = action === "logout" ? ["csrf"] : ["csrf", "id", "version"];
      if (action === "rename") keys.push("name");
      if (form.size !== keys.length || !keys.every(key => form.has(key))) {
        return html(400, errorPage("요청 형식이 올바르지 않습니다."));
      }
      if (action === "logout") {
        sessions.delete(token);
        res.setHeader("Set-Cookie", sessionCookie("", 0));
        return redirect();
      }
      if (action === "delete-preview") {
        const guest = await guestAtVersion(db, id, version);
        if (guest) return html(200, deletePage(guest, csrfProof(token, "delete", id, version)));
      } else if (action === "delete") {
        if (await deleteGuest(db, id, version)) return redirect();
      } else if (action === "rename") {
        const name = guestName(form.get("name"));
        if (!name) return html(400, errorPage("이름은 1~40자로 입력해 주세요. 제어 문자는 사용할 수 없습니다."));
        const result = await renameGuest(db, id, version, name);
        if (result === "ok") return redirect();
        if (result === "duplicate") return html(409, errorPage("이미 등록된 이름입니다. 다른 이름을 입력해 주세요."));
      }
      return html(409, errorPage("이 참석자 정보가 변경되었거나 삭제되었습니다. 명단을 다시 확인해 주세요."));
    }
    return json(404, { error: "not_found" });
  } catch (error) {
    const status = error.status || (error instanceof SyntaxError ? 400 : 500);
    if (status === 500) console.error("Request failed", error.code || error.name);
    if (!res.headersSent) json(status, { error: "request_failed" });
  }
});

server.listen(Number(process.env.PORT || 3000), process.env.HOST || "127.0.0.1", () => {
  const { address, port } = server.address();
  console.log(`Listening on http://${address}:${port}`);
});

function shutdown() {
  server.close(() => db.end().catch(error => {
    console.error("PostgreSQL 종료 오류", error.code || error.name);
    process.exitCode = 1;
  }));
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
