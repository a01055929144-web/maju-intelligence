// 서버 시작 시 한 번 실행(Next.js). 기능 묶음(lib/feature-profiles.ts)을 회사별 스위치 환경값으로 펼친다.
export async function register() {
  const { applyFeatureProfiles } = await import("./lib/feature-profiles");
  applyFeatureProfiles();
}
