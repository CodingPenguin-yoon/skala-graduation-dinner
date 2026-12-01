import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { readAdminPassword } from "./admin-password.mjs";

test("reads the environment or a mounted Secret and rejects incomplete configuration", t => {
  const dir = mkdtempSync(join(tmpdir(), "dinner-secret-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const secret = randomBytes(24).toString("hex");
  const file = join(dir, "secret");
  writeFileSync(file, secret + "\r\n");
  assert.equal(readAdminPassword({ ADMIN_PASSWORD_FILE: file }), secret);
  assert.equal(readAdminPassword({ ADMIN_PASSWORD: secret }), secret);
  assert.throws(() => readAdminPassword({ ADMIN_PASSWORD: "" }));
  assert.throws(() => readAdminPassword({ ADMIN_PASSWORD_FILE: file + ".missing" }));
  assert.throws(() => readAdminPassword({ ADMIN_PASSWORD: secret, ADMIN_PASSWORD_FILE: file }));
  const generated = readAdminPassword({ DATA_DIR: dir });
  assert.ok(generated.length >= 12);
  assert.equal(readAdminPassword({ DATA_DIR: dir }), generated);
});
