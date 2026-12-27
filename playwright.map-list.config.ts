import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// 지도 범위 회귀만 별도 dev 서버에서 실행한다. 공용 빌드·타 지도 시험의 키는 그대로 둔다.
const port = Number(process.env.PLAYWRIGHT_PORT || 3199);
const server = base.webServer;
if (!server || Array.isArray(server)) throw new Error("지도 시험에 단일 격리 서버가 필요합니다.");
export default defineConfig({
  ...base,
  testMatch: "map-viewport-list.spec.ts",
  workers: 1,
  use: { ...base.use, baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    ...server,
    command: `npm run dev -- --hostname 127.0.0.1 --port ${port}`,
    url: `http://127.0.0.1:${port}/dashboard/login`,
    reuseExistingServer: false,
    env: { ...server.env, CI_LAYOUT_FIXTURES: "enabled", NEXT_PUBLIC_KAKAO_MAP_APP_KEY: "local-map-list-fixture", NEXT_TELEMETRY_DISABLED: "1" }
  }
});
