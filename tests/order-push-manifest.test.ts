import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";

it("preserves installed app identity and supplies real Android PNG install icons", () => {
  const value = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
  expect(value).toMatchObject({ name: "MAJU 주문 알림", short_name: "MAJU", start_url: "/orders/notifications", scope: "/", display: "standalone" });
  expect(value.id).toBeUndefined(); // Keep the existing implicit start_url identity.
  for (const size of [192, 512]) {
    const src = `/order-push-icon-${size}.png`;
    expect(value.icons).toContainEqual({ src, sizes: `${size}x${size}`, type: "image/png", purpose: "any" });
    const png = readFileSync(`public${src}`);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
  }
  expect(value.icons).toContainEqual({ src: "/order-push-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" });
});

it("serves the store install identity only on the dedicated host", () => {
  const company = "https://maju-intelligence.vercel.app";
  const store = "https://maju-intelligence-store.vercel.app";
  const request = (url: string) => middleware(new NextRequest(url));
  expect(request(store).headers.get("location")).toBe(`${store}/store`);
  expect(request(`${store}/manifest.webmanifest`).headers.get("x-middleware-rewrite")).toBe(`${store}/store-app.webmanifest`);
  expect(request(`${company}/manifest.webmanifest`).headers.get("x-middleware-rewrite")).toBeNull();
  expect(middleware(new NextRequest("http://localhost/manifest.webmanifest", {
    headers: { host: new URL(store).host },
  })).headers.get("x-middleware-rewrite")).toBe("http://localhost/store-app.webmanifest");
  expect(JSON.parse(readFileSync("public/store-app.webmanifest", "utf8"))).toMatchObject({
    name: "MAJU 매장 주문", short_name: "MAJU 매장", id: "/store", start_url: "/store", display: "standalone",
  });
});
