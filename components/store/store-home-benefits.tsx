import { PublicPartnerMenuPanel } from "@/components/public-partner-menu-panel";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { readStoreMenu, storePartnersEnabled } from "@/lib/partner/store-menu";
import type { StorePortalAccount } from "@/lib/store/07-store-portal";

type Account = Pick<StorePortalAccount, "companyId" | "storeAccountId">;

/** 매장 홈 전용 서버 슬롯. 매장 소속·주소·참여사 범위는 혜택 모음과 같은 조회에서 확인한다. */
export async function StoreHomeBenefits({ account }: { account?: Account | null }) {
  if (!account || !storePartnersEnabled(account.companyId)) return null;

  const menu = await readStoreMenu(account.companyId, account.storeAccountId).catch(() => undefined);
  return <section aria-label="우리 지역 제휴 혜택">
    {menu === undefined ? <ErrorState bare message="제휴 혜택을 불러오지 못했습니다." />
      : !menu?.entry.options.length ? <EmptyState bare message="지금 우리 지역에 열린 제휴 혜택이 없습니다." />
      : <PublicPartnerMenuPanel key={menu.code} menu={[menu.entry]} fixedRegion={menu.entry.region} companyCode={menu.code} />}
  </section>;
}
