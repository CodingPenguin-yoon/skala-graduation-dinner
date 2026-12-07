import assert from "node:assert/strict";
import { chromium } from "playwright-core";

export async function sharedDeviceFlow(base, legacyKey) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    context.setDefaultTimeout(8000);
    const page = await context.newPage();
    await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    await page.goto(base);
    await page.evaluate(key => localStorage.setItem("skala-dinner-rsvp-2026", key), legacyKey);
    await page.reload();
    const click = name => page.getByRole("button", { name, exact: true }).click();
    const attend = () => click("✅ 참석합니다");
    const input = page.getByLabel("참석자 이름", { exact: true });
    const submit = async (label, status) => {
      const response = page.waitForResponse(r => r.url() === base + "/api/rsvp");
      await click(label);
      assert.equal((await response).status(), status);
    };
    await attend();
    await input.fill("기존 손님");
    await submit("참석 확정", 409);
    await click("등록한 이름 수정");
    await page.getByLabel("기존 등록 이름").fill("손님<둘>");
    await submit("이름 수정 저장", 200);
    const other = await context.newPage();
    await other.goto(base);
    await other.getByRole("button", { name: "✅ 참석합니다" }).click();
    await other.getByRole("button", { name: "다른 참석자 추가" }).click();
    await click("다른 참석자 추가");
    await input.fill("새 손님");
    // Commit the add on the server but drop its response before the page sees it.
    await page.route("**/api/rsvp", async route => {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      await route.abort();
    }, { times: 1 });
    await click("새 참석자 확정");
    await page.getByRole("status").filter({ hasText: "다시 시도" }).waitFor();
    // Another tab completes an independent add while the first tab still needs to retry.
    await other.getByLabel("참석자 이름", { exact: true }).fill("다른 탭");
    await other.getByRole("button", { name: "새 참석자 확정" }).click();
    await other.getByRole("status").filter({ hasText: "다른 탭님" }).waitFor();
    await page.reload();
    await attend();
    assert.equal(await page.getByRole("button", { name: "다른 참석자 추가" }).isVisible(), false);
    await input.fill("새 손님");
    await submit("참석 확정", 200);
    await page.getByRole("status").filter({ hasText: "새 손님" }).waitFor();
    // Sharing a name is not sharing an RSVP: adding a namesake must increase the count.
    await click("다른 참석자 추가");
    await input.fill("새 손님");
    await submit("새 참석자 확정", 200);
  } finally {
    await browser.close();
  }
}
