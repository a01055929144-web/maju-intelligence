import type { Metadata } from "next";
import { Noto_Sans_KR } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { SiteFetchHeader } from "@/components/site-fetch-header";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://maju-intelligence.vercel.app";

const majuSans = Noto_Sans_KR({
  weight: "variable",
  display: "swap",
  preload: false,
  variable: "--font-maju-sans",
  fallback: ["Apple SD Gothic Neo", "Malgun Gothic", "sans-serif"]
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "MAJU",
  description: "식자재 유통사의 영업·주문·배송을 한 화면에서 관리하는 MAJU입니다.",
  openGraph: {
    title: "MAJU",
    description: "식자재 유통사의 영업·주문·배송을 한 화면에서 관리하는 MAJU입니다.",
    siteName: "MAJU",
    locale: "ko_KR",
    type: "website"
  },
  twitter: {
    card: "summary_large_image",
    title: "MAJU",
    description: "식자재 유통사의 영업·주문·배송을 한 화면에서 관리하는 MAJU입니다."
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <head>
        {/* Chrome install discovery needs the manifest before streamed page metadata. */}
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body className={majuSans.variable}>
        <Script id="maju-install-prompt" strategy="beforeInteractive">{`
          window.addEventListener("beforeinstallprompt", function (event) {
            event.preventDefault();
            window.majuInstallPrompt = event;
          });
          window.addEventListener("appinstalled", function () {
            delete window.majuInstallPrompt;
            window.majuAppInstalled = true;
          });
        `}</Script>
        <SiteFetchHeader />
        {children}
      </body>
    </html>
  );
}
