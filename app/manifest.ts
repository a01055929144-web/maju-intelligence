import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "MAJU 주문 알림", short_name: "MAJU", start_url: "/orders/notifications", scope: "/", display: "standalone",
    background_color: "#ffffff", theme_color: "#0f766e", icons: [
      { src: "/order-push-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/order-push-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/order-push-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }
    ] };
}
