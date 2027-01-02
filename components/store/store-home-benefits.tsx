import { ErrorState } from "@/components/ui/state";
import { partnerBenefits, type PublicBenefitRow } from "@/domains/partner/public-menu";
import { readStoreMenu, storePartnersEnabled } from "@/lib/partner/store-menu";
import { supabaseRequest } from "@/lib/store";
import type { StorePortalAccount } from "@/lib/store/07-store-portal";
import { StoreBenefitCards } from "./store-benefit-cards";

type Account = Pick<StorePortalAccount, "companyId" | "storeAccountId">;

/** 수신사·로그인 매장·주소는 서버에서 확인한다. 공개 단가표와 혜택 모음은 기존 메뉴를 유지한다. */
export async function StoreHomeBenefits({ account }: { account?: Account | null }) {
  if (!account || !storePartnersEnabled(account.companyId)) return null;

  try {
    const menu = await readStoreMenu(account.companyId, account.storeAccountId);
    if (!menu?.entry.options.length) return null;
    const rows = await supabaseRequest<PublicBenefitRow[]>("rpc/list_partner_benefits_v1", {
      method: "POST", body: JSON.stringify({ p_company: account.companyId, p_region: menu.entry.region }),
    });
    const cards = partnerBenefits(menu.entry, rows);
    if (!cards.length) return null;
    return <StoreBenefitCards key={account.storeAccountId} cards={cards} companyCode={menu.code} region={menu.entry.region} />;
  } catch (error) {
    // S15c 설치 전에는 RPC를 대신해 다른 범위의 광고를 읽지 않는다.
    if (error instanceof Error && /PGRST202|42883/.test(error.message) && error.message.includes("list_partner_benefits_v1")) return null;
    return <ErrorState bare message="제휴 혜택을 불러오지 못했습니다." />;
  }
}
