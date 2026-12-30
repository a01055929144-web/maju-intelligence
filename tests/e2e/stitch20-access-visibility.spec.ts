import { expect, test } from "@playwright/test";
import { resolve } from "node:path";

// 실제 기사 배정이나 비밀번호 조회 없이 적재 화면의 출입 부품만 렌더한다.
for (const width of [390, 1440]) test(`적재 화면을 떠나면 늦은 응답까지 가린다 ${width}`, async ({ page }) => {
  const { build } = await import("vite");
  const entry = resolve("access-fixture.tsx");
  const bundle = await build({
    configFile: false, envDir: false, logLevel: "error",
    resolve: { alias: { "@": resolve(".") } },
    define: { "process.env.NODE_ENV": '"production"' },
    oxc: { jsx: { runtime: "automatic" } },
    build: { write: false, lib: { entry, name: "AccessFixture", formats: ["iife"] } },
    plugins: [{
      name: "access-fixture",
      resolveId(id) { if (id === entry) return id; },
      load(id) {
        if (id === entry) return `
          import { createRoot } from "react-dom/client";
          import { MobileStoreAccessPassword } from "@/components/mobile-store-access-password";
          createRoot(document.getElementById("root")).render(<MobileStoreAccessPassword enabled stopId="synthetic" />);
        `;
      }
    }]
  });
  const result = Array.isArray(bundle) ? bundle[0] : bundle;
  if (!("output" in result)) throw new Error("합성 화면 번들 없음");
  await page.setViewportSize({ width, height: 844 });
  await page.route("http://fixture.test/", route => route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' }));
  await page.route("**/api/mobile/store-access-password", route => route.fulfill({ json: { accessPassword: "SYNTHETIC" } }));
  await page.goto("http://fixture.test/");
  await page.addScriptTag({ content: result.output[0].code });
  const show = page.getByRole("button", { name: "출입 비밀번호 보기" });
  await show.click();
  await expect(page.getByText("SYNTHETIC")).toBeVisible();
  const switchAway = () => page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await switchAway();
  await expect(show).toBeVisible();
  await page.route("**/api/mobile/store-access-password", async route => {
    await switchAway();
    await route.fulfill({ json: { accessPassword: "DELAYED" } });
  });
  const aborted = page.waitForEvent("requestfailed", request => request.url().endsWith("/api/mobile/store-access-password"));
  await show.click();
  await aborted;
  await expect(show).toBeVisible();
  await expect(page.getByText("DELAYED")).toHaveCount(0);
});
