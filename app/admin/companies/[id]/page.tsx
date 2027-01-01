import { canSetSignupPrice, readSignupPrice } from "@/lib/admin-signup-price";
import { SignupPrice } from "./signup-price";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { fields, getRegionBoard } from "@/application/admin/region-board";
import { getCompanySalesSummary } from "@/application/admin/company-sales-summary";
import { AdminPageHeader } from "@/app/admin/admin-page-header";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getAdminSession } from "@/lib/auth";
import { getManagedCompanyAccounts, type ManagedCompanyAccount } from "@/lib/store";
import { getSubscription } from "@/lib/store/12-subscriptions";
import { getAdminStoreDirectory } from "@/lib/admin-store-directory";
import { listStoreInquiries } from "@/lib/store-inquiries";
import { storeInquiryEnabled } from "@/lib/store-inquiry-feature";
import { hasFeatureRollout, isFeatureEnabled } from "@/lib/feature-flags";
import { documentSharingEnabled } from "@/lib/pricing/document-share-feature";
import { companyLinkOverview } from "@/lib/pricing/company-links";

const tabs = {
  info: "정보", accounts: "계정", sales: "영업", regions: "지역", inquiries: "문의",
  stores: "매장", links: "링크", billing: "결제", imports: "가져오기",
};
const fieldNames = { general: "종합", seafood: "수산", meat: "축산", liquor: "주류", oil: "유지" };
const unavailable = <p role="alert">조회에 실패했습니다. 다시 조회해 주세요.</p>;
const off = <p>기능이 꺼져 있습니다.</p>;

function entries(rows: string[], empty: string) {
  if (!rows.length) return <p>{empty}</p>;
  return <ul className="divide-y">{rows.map((row, index) => <li className="break-words py-3" key={index}>{row}</li>)}</ul>;
}

async function detail(company: ManagedCompanyAccount, tab: string) {
  const { id } = company;
  switch (tab) {
    case "sales": {
      const result = await getCompanySalesSummary(id);
      if (!result) return null;
      if (result.status !== "ok") return result.status === "off" ? off : unavailable;
      const row = result.rows.find(item => item.companyId === id);
      if (!row) return <p>영업 기록이 없습니다.</p>;
      return entries([
        `활성 매장 수 ${row.activeStoreCount}곳`,
        `누적 주문 수 ${row.orderCount === "off" ? "꺼짐" : row.orderCount === "error" ? "조회 실패" : row.orderCount + "건"}`,
        `문의 처리율 ${row.inquiryRate}`, `상담 처리율 ${row.consultationRate}`,
        `누적 리드 ${row.leadCount}건`, `이번 주 연락 ${row.contactCount}건`,
        `이번 주 신규 연결 ${row.newStoreCount}건`, `이번 주 첫 주문 ${row.firstOrderCount === null ? "주문 기능 꺼짐" : row.firstOrderCount + "건"}`,
        `최근 사용일 ${row.lastUsedOn ?? "기록 없음"}`,
      ], "");
    }
    case "regions": {
      const board = await getRegionBoard(id);
      if (!board) return null;
      const rows = board.companies.filter(row => row.companyId === id);
      const areas = new Set(rows.map(row => row.area));
      return <>
        <p>조회 기준 {new Date(board.asOf).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}</p>
        {board.coverageState === "error" ? unavailable : entries(rows.map(row =>
          `${row.province} ${row.area} · ${row.count ? "같은 지역 고객사 " + row.count + "곳" : "지역 확인 필요"}`), "배정 지역이 없습니다.")}
        {board.partnerState === "on" && <>
          <p>광고 · 전국 · {board.advertising || "빈자리"}</p>
          {entries(board.slots.filter(slot => areas.has(slot.area)).map(slot => slot.area + " · " + fields.map(field =>
            fieldNames[field] + " " + (slot.occupants[field] || "빈자리")).join(" · ")), "해당 지역 제휴 칸이 없습니다.")}
        </>}
        {board.partnerState === "off" && <p>제휴 기능이 꺼져 있습니다.</p>}
        {board.partnerState === "error" && <p role="alert">제휴 현황 조회에 실패했습니다.</p>}
      </>;
    }
    case "accounts":
      return entries([company.customerEmail || "로그인 이메일 미등록", company.hasPassword ? "비밀번호 설정됨" : "비밀번호 미설정"], "");
    case "inquiries":
      if (!storeInquiryEnabled(id)) return off;
      return entries((await listStoreInquiries(id)).map(row => `${row.store_name} · ${row.status} · ${row.created_at}`), "문의가 없습니다.");
    case "stores": {
      if (!hasFeatureRollout("ADMIN_STORE_MANAGEMENT")) return off;
      const stores = await getAdminStoreDirectory();
      return entries(stores.flatMap(store => store.connections.filter(link => link.companyId === id)
        .map(link => `${store.storeName} · ${link.status}`)), "연결된 매장이 없습니다.");
    }
    case "links":
      if (!isFeatureEnabled("COMPANY_LINK_UNIFY", id) || !documentSharingEnabled(id)) return off;
      return entries((await companyLinkOverview(id)).links.map(link => `${link.title} · 만료 ${link.expiresAt ?? "미지정"}`), "활성 링크가 없습니다.");
    case "billing": {
      const subscription = await getSubscription(id);
      if (!subscription) return <p>등록된 구독이 없습니다.</p>;
      if (subscription.companyId !== id) return unavailable;
      return entries([`상태 ${subscription.status}`, `월 이용료 ${subscription.planAmountWon.toLocaleString()}원`, `다음 결제일 ${subscription.nextBillingDate ?? "미정"}`], "");
    }
    case "imports":
      return entries(company.recentUploads.filter(upload => upload.companyId === id).map(upload => `${upload.createdAt} · ${upload.rows}행`), "가져오기 이력이 없습니다.");
    default:
      return <div className="space-y-3">
        <p>{company.name} · {company.status}</p>
        <div className="flex flex-wrap gap-4">
          <Link className={buttonClass({ variant: "outline" })} href={`/admin/companies/${id}/profile`}>회사 정보</Link>
          <Link className={buttonClass({ variant: "outline" })} href={`/admin/companies/${id}/setup`}>초기 설정</Link>
        </div>
      </div>;
  }
}

export default async function CompanyDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  const { id } = await params;
  const requested = (await searchParams).tab;
  const admin = canSetSignupPrice(session);
  if (requested === "settings" && !admin) notFound();
  const visibleTabs = admin ? { ...tabs, settings: "설정" } : tabs;
  const tab = typeof requested === "string" && Object.hasOwn(visibleTabs, requested) ? requested : "info";
  const payload = await getManagedCompanyAccounts().catch(() => null);
  if (!payload) return unavailable;
  if (payload.source === "empty") return off;
  const company = payload.companies.find(row => row.id === id);
  if (!company) notFound();
  const content = tab === "settings" && admin
    ? await readSignupPrice(company.id).then(initial => <SignupPrice key={company.id + initial} companyId={company.id} initial={initial} />).catch(() => unavailable)
    : await detail(company, tab).catch(() => unavailable);
  if (content === null) redirect("/admin/login");
  return <main className="maju-app-bg min-h-screen">
    <AdminPageHeader active="companies" session={session} title={company.name} subtitle="고객사 상세" />
    <section className="mx-auto max-w-7xl space-y-4 px-4 py-4">
      <nav aria-label="고객사 상세" className="flex flex-wrap gap-2">
        {Object.entries(visibleTabs).map(([key, label]) =>
          <Link key={key} aria-current={tab === key ? "page" : undefined} className={buttonClass({ variant: tab === key ? "default" : "outline", size: "touch" })}
            href={`/admin/companies/${encodeURIComponent(id)}?tab=${key}`}>{label}</Link>)}
      </nav>
      <Card><CardContent className="pt-4">{content}</CardContent></Card>
    </section>
  </main>;
}
