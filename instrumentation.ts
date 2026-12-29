// 서버 시작 시 한 번 실행(Next.js). 관리자 화면의 기능 묶음(company_feature_profiles)을 회사별 스위치 환경값으로 펼치고,
// 다른 서버 인스턴스에서 바꾼 값도 1분 안에 따라오도록 다시 읽는다.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { refreshFeatureProfiles } = await import("./lib/feature-profiles-runtime");
  await refreshFeatureProfiles();
  const timer = setInterval(() => void refreshFeatureProfiles(), 60_000);
  timer.unref?.();
}
