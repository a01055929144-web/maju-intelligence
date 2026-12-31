import { test } from "@playwright/test";
import { uploadThreeMonths } from "./purchase-three-months-steps";

for (const width of [390, 1440]) test(`합성 세 달 매입 이력과 최신가 ${width}`, async ({ page }) => {
  await uploadThreeMonths(page, width);
});
