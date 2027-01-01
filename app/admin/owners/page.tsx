import AdminStoresPage from "../stores/page";

// 12/31 관리자 리뉴얼: 점주 관리는 메뉴 한 칸(매장 관리와 따로 켜짐). 화면은 매장 관리의 구성원 목록을 그대로 씁니다.
export default async function AdminOwnersPage({ searchParams }: { searchParams: Promise<{ duplicate?: string; q?: string }> }) {
  const params = await searchParams;
  return AdminStoresPage({ searchParams: Promise.resolve({ duplicate: params.duplicate, q: params.q, view: "members" }) });
}
