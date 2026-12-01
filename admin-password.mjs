import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join, resolve } from "node:path";

export function readAdminPassword(env = process.env) {
  let password;
  if (env.ADMIN_PASSWORD_FILE !== undefined && env.ADMIN_PASSWORD !== undefined) {
    throw new Error("ADMIN_PASSWORD_FILE과 ADMIN_PASSWORD 중 하나만 설정하세요.");
  }
  if (env.ADMIN_PASSWORD_FILE !== undefined) {
    password = readFileSync(env.ADMIN_PASSWORD_FILE, "utf8").replace(/\r?\n$/, "");
  } else if (env.ADMIN_PASSWORD !== undefined) {
    password = env.ADMIN_PASSWORD;
  } else {
    const directory = resolve(env.DATA_DIR || "data");
    const path = join(directory, "admin-password");
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    try {
      writeFileSync(path, randomBytes(24).toString("base64url") + "\n", { mode: 0o600, flag: "wx" });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    console.log("총무 비밀번호 파일:", path);
    password = readFileSync(path, "utf8").trimEnd();
  }
  if (password.length < 12) throw new Error("총무 비밀번호를 12자 이상으로 설정하세요.");
  return password;
}
