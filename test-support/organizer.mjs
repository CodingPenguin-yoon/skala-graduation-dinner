import assert from "node:assert/strict";
import { chromium } from "playwright-core";

export async function organizerFlow(t, { base, login, password, register, roster, legacyRows }) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 760 } });
    ctx.setDefaultTimeout(4000);
    await ctx.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await ctx.newPage();
    const list = () => page.goto(base + "/check");
    await list();
    await page.getByLabel("총무 비밀번호").fill(password);
    await page.getByRole("button", { name: "로그인" }).click();
    await page.getByRole("button", { name: "로그아웃" }).waitFor();
    const cookie = (await ctx.cookies()).map(c => `${c.name}=${c.value}`).join("; ");
    const row = id => page.locator("li").filter({ has: page.locator(`input[name=id][value="${id}"]`) });
    const fields = async (scope, action) => {
      const form = scope.locator(`form[action="/check/${action}"]`);
      assert.equal(await form.count(), 1, `expected one ${action} form for this target`);
      assert.equal(await form.getAttribute("method"), "post");
      return form.evaluate(el => Object.fromEntries(new FormData(el)));
    };
    const post = (action, values, headers = { Cookie: cookie }) => fetch(`${base}/check/${action}`, {
      method: "POST", redirect: "manual", headers, body: new URLSearchParams(values)
    });
    const button = (scope, name) => scope.getByRole("button", { name, exact: true });
    const [target, sibling] = legacyRows.map(r => r.registration_hash);

    await t.test("only a signed-in organizer can submit a single, CSRF-protected target/action", async () => {
      await list();
      const before = await roster();
      const rename = { ...await fields(row(target), "rename"), name: "보호된 수정" };
      const preview = await fields(row(target), "delete-preview");
      await button(row(target), "삭제").click();
      const confirm = await fields(page, "delete");
      assert.equal((await post("delete", preview)).status, 403);
      const other = (await login(password)).headers.get("set-cookie").split(";")[0];
      for (const [action, data] of [["rename", rename], ["delete-preview", preview], ["delete", confirm]]) {
        assert.ok(data.csrf);
        assert.equal((await post(action, data, {})).status, 401);
        assert.equal((await post(action, data, { Cookie: other })).status, 403);
        assert.equal((await post(action, { ...data, csrf: "" })).status, 403);
        assert.equal((await post(action, data, { Cookie: cookie, Origin: "https://unrelated.invalid" })).status, 403);
        assert.equal((await post(action, { ...data, id: sibling })).status, 403);
        assert.equal((await fetch(`${base}/check/${action}?${new URLSearchParams(data)}`, { headers: { Cookie: cookie } })).ok, false);
        assert.equal((await post(action, [...Object.entries(data), ["id", sibling]])).ok, false);
      }
      assert.deepEqual(await roster(), before);
    });

    await t.test("rename rejects invalid names and normalized legacy collisions without touching the roster", async () => {
      await list();
      const before = await roster();
      const guest = before.find(r => r.name === "첫 손님");
      const form = await fields(row(guest.registration_hash), "rename");
      for (const name of ["\t", "가".repeat(41), "금지\u0001문자"]) {
        assert.equal((await post("rename", { ...form, name })).status, 400);
      }
      const collision = await post("rename", { ...form, name: "　이전 응답　" });
      assert.equal(collision.status, 409);
      assert.match(await collision.text(), /이미 등록/);
      assert.deepEqual(await roster(), before);
    });

    await t.test("browser edits one namesake, previews and cancels deletion, rejects stale forms, then confirms", async () => {
      await list();
      const before = await roster();
      const name = `가<&\"'b>`;
      const expected = before.map(r => r.registration_hash === target ? { ...r, name } : r);
      const targetRow = row(target);
      const edit = async value => {
        await targetRow.getByText("이름 수정", { exact: true }).click();
        await targetRow.getByLabel("새 이름").fill(value);
        await button(targetRow, "저장").click();
        await page.waitForURL(base + "/check");
      };
      await edit(`　${name.normalize("NFD")}　`);
      assert.deepEqual(await roster(), expected);
      assert.equal(await targetRow.locator("strong").innerText(), name);
      assert.equal(await targetRow.getByLabel("새 이름").inputValue(), name);
      const oldRename = await fields(targetRow, "rename");
      const oldPreview = await fields(targetRow, "delete-preview");
      await button(targetRow, "삭제").click();
      assert.ok(await page.getByText(name, { exact: true }).isVisible());
      const oldDelete = await fields(page, "delete");
      assert.deepEqual(await roster(), expected);
      await page.getByRole("link", { name: "취소", exact: true }).click();
      assert.deepEqual(await roster(), expected);
      await edit("다른 이름");
      await edit(name); // ABA: showing the same name again must not revive an older form.
      assert.equal((await post("rename", { ...oldRename, name: "오래된 수정" })).status, 409);
      assert.equal((await post("delete-preview", oldPreview)).status, 409);
      assert.equal((await post("delete", oldDelete)).status, 409);
      assert.deepEqual(await roster(), expected);
      await button(targetRow, "삭제").click();
      const finalDelete = await fields(page, "delete");
      await button(page, "삭제 확인").click();
      await page.waitForURL(base + "/check");
      assert.deepEqual(await roster(), before.filter(r => r.registration_hash !== target));
      assert.equal((await post("delete", finalDelete)).status, 409);
      assert.equal(await page.locator(".count").innerText(), `${before.length - 1}명`);
      assert.deepEqual(await (await fetch(base + "/api/count")).json(), { count: before.length - 1 });
    });

    await t.test("simultaneous edits and public registrations cannot create a normalized duplicate", async () => {
      await list();
      const before = await roster();
      const targets = before.filter(r => ["첫 손님", "다음 손님"].includes(r.name));
      assert.equal(targets.length, 2);
      const forms = await Promise.all(targets.map(r => fields(row(r.registration_hash), "rename")));
      const name = "경합 손님";
      const [a, b, registration] = await Promise.all([
        post("rename", { ...forms[0], name }), post("rename", { ...forms[1], name: name.normalize("NFD") }),
        register(`　${name}　`)
      ]);
      assert.equal(registration.status, 200);
      const after = await roster();
      const matches = after.filter(r => r.name === name);
      assert.equal(matches.length, 1);
      const winner = targets.findIndex(r => r.registration_hash === matches[0].registration_hash);
      assert.deepEqual([a.status, b.status], targets.map((_, i) => i === winner ? 303 : 409));
      const originals = before.map(r => r.registration_hash === matches[0].registration_hash ? { ...r, name } : r);
      assert.deepEqual(after.filter(r => winner !== -1 || r.registration_hash !== matches[0].registration_hash), originals);
      assert.deepEqual(await registration.json(), { count: after.length });
    });
    await t.test("deleting one exact namesake keeps the other; logout invalidates open forms", async () => {
      await list();
      const before = await roster();
      const twins = before.filter(r => r.name === legacyRows[1].name);
      assert.equal(twins.length, 2);
      const [remove, keep] = twins.map(r => r.registration_hash);
      const abandoned = await fields(row(keep), "rename");
      await button(row(remove), "삭제").click();
      await button(page, "삭제 확인").click();
      await page.waitForURL(base + "/check");
      const expected = before.filter(r => r.registration_hash !== remove);
      assert.deepEqual(await roster(), expected);
      await button(page, "로그아웃").click();
      await page.getByLabel("총무 비밀번호").waitFor();
      assert.equal(await page.locator("li, input[name=id], input[name=csrf]").count(), 0);
      assert.equal((await post("rename", { ...abandoned, name: "만료된 수정" })).status, 401);
      assert.deepEqual(await roster(), expected);
    });
  } finally {
    await browser.close();
  }
}
