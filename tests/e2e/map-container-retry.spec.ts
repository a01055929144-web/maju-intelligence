import { expect, test } from "@playwright/test";
import { resolve } from "node:path";

// 실제 컴포넌트만 별도 번들로 렌더한다. 공용 Next 빌드의 지도 키와 외부 SDK가 필요 없다.
test("지도 오류 뒤 다시 붙은 칸은 숨겨진 동안 기다리고 표시될 때 한 번만 초기화한다", async ({ page }) => {
  const { build } = await import("vite");
  const result = await build({
    configFile: false,
    envDir: false,
    oxc: { jsx: { runtime: "automatic" } },
    define: { "process.env.NEXT_PUBLIC_KAKAO_MAP_APP_KEY": "undefined", "process.env.NODE_ENV": '"production"' },
    logLevel: "error",
    resolve: { alias: { "@": resolve(".") } },
    build: { write: false, lib: { entry: resolve("map-retry.tsx"), name: "MapRetry", formats: ["iife"] } },
    plugins: [{
      name: "map-retry",
      resolveId(id) { if (id === resolve("map-retry.tsx")) return id; },
      load(id) {
        if (id !== resolve("map-retry.tsx")) return;
        return `
          import React from "react";
          import { createRoot } from "react-dom/client";
          import { KakaoAddressMap } from "@/components/kakao-address-map";
          let attempts = 0;
          window.kakao = { maps: {
            load: done => done(), services: { Geocoder: class {} }, event: { addListener() {}, removeListener() {} },
            LatLng: class {}, LatLngBounds: class {},
            Map: class {
              constructor(node) {
                if (++attempts === 1) throw new Error("synthetic map failure");
                node.textContent = "지도 생성 " + attempts;
                this.relayout = () => node.title = String(node.clientWidth);
              }
              getLevel() { return 8; }
            }
          }};
          createRoot(document.getElementById("root")).render(
            React.createElement(KakaoAddressMap, { appKey: "fixture", markers: [], showList: false })
          );
        `;
      }
    }]
  });
  const output = Array.isArray(result) ? result[0].output : result.output;
  await page.route("http://map.test/", route => route.fulfill({ contentType: "text/html", body: '<style>.h-full {height:100%} #root {width:600px;height:400px}</style><div id="root"></div>' }));
  await page.clock.install();
  await page.goto("http://map.test/");
  await page.addScriptTag({ content: output[0].code });
  const retry = page.getByRole("button", { name: "지도 다시 불러오기" });
  await expect(retry).toBeVisible();
  const root = page.locator("#root");
  await root.evaluate(node => { node.style.height = "0px"; });
  await retry.click();
  await expect(page.getByRole("button", { name: "지도 확대" })).toBeAttached();
  await page.clock.runFor(40_000);
  await expect(retry).toHaveCount(0);
  await root.evaluate(node => { node.style.height = "400px"; });
  const map = page.getByText("지도 생성 2", { exact: true });
  await expect(map).toBeVisible();
  await expect(map).toHaveAttribute("title", "600");
  await root.evaluate(node => { node.style.width = "360px"; });
  await expect(map).toHaveAttribute("title", "360");
});
