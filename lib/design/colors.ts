// 디자인 고정 규칙(docs/design/DESIGN_SYSTEM.md 1절)의 색을 코드에서 직접 값으로 써야 하는 곳
// (카카오 지도 마커·캔버스·차트·푸시 아이콘처럼 tailwind 클래스를 못 쓰는 곳)은 여기 값만 쓴다.
// 화면(className)에서는 tailwind 이름(teal-700, emerald-700 …)을 쓴다.

export const MAJU_COLORS = {
  primary: "#0f766e", // teal-700 — 주색
  primaryStrong: "#115e59", // teal-800
  primarySoft: "#f0fdfa", // teal-50
  ink: "#0f172a", // slate-900 — 본문 글자
  inkMuted: "#475569", // slate-600 — 보조 글자
  line: "#e2e8f0", // slate-200 — 구분선
  canvas: "#f6f7f9", // --maju-canvas
  sidebar: "#111827" // --maju-sidebar
} as const;

// 상태색 5가지 — 뜻 고정(DESIGN_SYSTEM 1-3). 다른 뜻으로 쓰지 않는다.
export type MajuStatusTone = "success" | "warning" | "danger" | "active" | "neutral";

export const MAJU_STATUS_COLORS: Record<MajuStatusTone, { solid: string; soft: string; text: string }> = {
  success: { solid: "#059669", soft: "#ecfdf5", text: "#047857" }, // emerald 600/50/700 — 완료·정상·이익
  warning: { solid: "#d97706", soft: "#fffbeb", text: "#92400e" }, // amber 600/50/800 — 확인 필요·대기
  danger: { solid: "#e11d48", soft: "#fff1f2", text: "#be123c" }, // rose 600/50/700 — 오류·손해·반품
  active: { solid: "#0f766e", soft: "#f0fdfa", text: "#115e59" }, // teal 700/50/800 — 진행 중·선택됨
  neutral: { solid: "#64748b", soft: "#f8fafc", text: "#475569" } // slate 500/50/600 — 끝남·비활성
};
