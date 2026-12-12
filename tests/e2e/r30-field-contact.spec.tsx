import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "@playwright/test";
import { ContactEntryPanel } from "@/app/mobile/field/contact-entry-panel";

for (const width of [1440, 390]) test(`R30 contact form fits ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  const form = renderToStaticMarkup(<ContactEntryPanel companyId="synthetic-company" userId="synthetic-user" leadId="00000000-0000-4000-8000-000000000001" store={null} targetName="합성 매장" holidays={[]} />);
  await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1"><main class="mobile-shell mx-auto max-w-md p-3">${form}</main>`);
  for (const css of readdirSync(".next/static/css").filter((file) => file.endsWith(".css")))
    await page.addStyleTag({ content: readFileSync(`.next/static/css/${css}`, "utf8") });
  await expect(page.getByRole("region", { name: "현장 컨택" })).toBeVisible();
  await expect(page.getByRole("button", { name: "저장" })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`r30-field-contact-${width}.png`) });
});
