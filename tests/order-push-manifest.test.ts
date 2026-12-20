import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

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
