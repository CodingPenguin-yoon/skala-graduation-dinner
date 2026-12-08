import assert from "node:assert/strict";
import { chromium } from "playwright-core";

export async function registrationFlow(base, roster) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    ctx.setDefaultTimeout(8000);
    await ctx.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await ctx.newPage();
    async function openForm() {
      await page.goto(base);
      await page.getByRole("button", { name: "✅ 참석합니다" }).click();
    }
    const input = page.getByRole("textbox");
    const submit = page.getByRole("button", { name: "참석 확정", exact: true });
    const status = page.locator("#rsvpMessage");
    async function send(name) {
      await input.fill(name);
      const [response] = await Promise.all([page.waitForResponse(r => r.url() === base + "/api/rsvp"), submit.click()]);
      assert.deepEqual(response.request().postDataJSON(), { name });
      assert.equal(response.status(), 200);
      const result = await response.json();
      await status.filter({ hasText: name }).waitFor();
      assert.match(await page.locator("#classPct").innerText(), new RegExp(`^${result.count}/`));
    }
    // Returning visitors may still have a key, but it must not identify anyone.
    await page.goto(base);
    await page.evaluate(() => localStorage.setItem("skala-dinner-rsvp-2026", "a".repeat(48)));
    await openForm();
    assert.equal(await status.innerText(), "");
    const result = page.locator("#result");
    assert.equal(await result.getByRole("textbox").count(), 1);
    assert.equal(await result.getByRole("button").count(), 1);
    assert.equal(await result.locator("p:not([role=status])").count(), 0);
    const slack = result.getByRole("link", { name: /슬랙 공지/ });
    assert.equal(await slack.getAttribute("href"), "https://theskala.slack.com/archives/C0BE1K7DMML");
    assert.equal(await slack.isVisible(), true);

    const before = await roster();
    await send("첫 손님");
    await send("다음 손님"); // same tab and form; no reload or special add operation
    const after = await roster();
    assert.equal(after.length, before.length + 2);
    assert.equal(after.filter(r => r.name === "첫 손님" || r.name === "다음 손님").length, 2);
    await send("첫 손님");
    assert.deepEqual(await roster(), after);

    // A network failure after COMMIT must not turn a normal retry into a new guest.
    await page.route("**/api/rsvp", async route => {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      await route.abort();
    }, { times: 1 });
    await input.fill("재시도 손님");
    await submit.click();
    await status.filter({ hasText: /다시 시도/ }).waitFor();
    const committed = await roster();
    assert.equal(committed.length, after.length + 1);
    assert.equal(committed.filter(r => r.name === "재시도 손님").length, 1);
    await openForm();
    await send("재시도 손님");
    assert.deepEqual(await roster(), committed);
    assert.deepEqual(await page.evaluate(async () => ({
      persistent: Object.keys(localStorage), temporary: Object.keys(sessionStorage),
      databases: (await indexedDB.databases()).map(db => db.name)
    })), { persistent: ["skala-dinner-rsvp-2026"], temporary: [], databases: [] });
    assert.deepEqual(await ctx.cookies(), []);
  } finally {
    await browser.close();
  }
}
