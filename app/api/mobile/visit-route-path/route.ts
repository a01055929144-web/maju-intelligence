import { NextRequest, NextResponse } from "next/server";
import { getRequestAuthScope } from "@/lib/auth";
import { isValidKoreanCoordinate } from "@/domains/shared/korean-coordinate";
import { requestPedestrianRoadPath } from "@/lib/tmap";
import { requestKakaoWalkPath } from "@/lib/kakao-walk-route";

// 12/27 대표 "직선 말고 진짜 길대로": [지도 · 가는 길] 동선을 실제 걷는 길로 그린다.
// 카카오맵 도보 경로(화면 지도와 같은 길 데이터)를 먼저, 안 되면 TMAP 보행자 길찾기.
// 저장하지 않는다. 실패하면 { path: [] } → 화면은 직선으로 그린다.
export const maxDuration = 10;
const MAX_POINTS = 21; // 내 위치 + 최대 20곳

export async function POST(request: NextRequest) {
  const auth = await getRequestAuthScope(request);
  if (!auth.ok || !auth.companyId || !auth.customerSession?.companyMemberId) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { points?: unknown } | null;
  const points = (Array.isArray(body?.points) ? body.points : []).slice(0, MAX_POINTS).flatMap((point) => {
    const lat = Number((point as { lat?: unknown })?.lat), lng = Number((point as { lng?: unknown })?.lng);
    return isValidKoreanCoordinate(lat, lng) ? [{ lat, lng }] : [];
  });
  if (points.length < 2) return NextResponse.json({ message: "길을 그릴 지점이 부족합니다." }, { status: 400 });
  const kakao = await requestKakaoWalkPath(points, { deadlineMs: 4000 }).catch(() => null);
  const result = kakao ?? await requestPedestrianRoadPath(points, { deadlineMs: 4500 }).catch(() => null);
  const provider = kakao ? "kakao" : result ? "tmap" : "none";
  return NextResponse.json({ ...(result ?? { distanceM: 0, durationSec: 0, path: [] }), provider }, { headers: { "Cache-Control": "private, no-store" } });
}
