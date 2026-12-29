import { notFound } from "next/navigation";
import { WelcomeLanding } from "@/components/landing/welcome-landing";
import { isFeatureEnabled } from "@/lib/feature-flags";

export const dynamic = "force-dynamic";
export const metadata = { title: "MAJU" };

/** LANDING_V1(전역 FEATURE_LANDING_V1)이 꺼져 있으면 이 주소는 없는 것으로 본다. */
export default function WelcomePage() {
  if (!isFeatureEnabled("LANDING_V1")) notFound();
  const kakao = process.env.LANDING_CONTACT_KAKAO_URL?.trim();
  return <WelcomeLanding kakaoUrl={kakao && /^https:\/\//.test(kakao) ? kakao : undefined} phone={process.env.LANDING_CONTACT_PHONE?.trim() || undefined} />;
}
