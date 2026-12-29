"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CommonTableColumn } from "@/components/common-data-table";
import { CopyTextButton } from "@/components/copy-text-button";
import { CustomerOrderStatusCard } from "@/components/customer-order-status-card";
import { CustomerFixedItemsTab } from "@/components/customers/customer-fixed-items-tab";
import { SalesPartnerPanel } from "@/components/customers/sales-partner-panels";
import { PartnerDirectory } from "@/components/partners/partner-directory";
import { PartnerProfileForm, type PartnerProfileValue } from "@/components/partners/partner-profile-form";
import type { PartnerRow } from "@/domains/partner/directory";
import { RELATIONSHIP_TERMINATED } from "@/domains/customer/relationship-filter";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { formatPhoneNumber } from "@/lib/phone";

// CC-73: 매출처(거래처) 화면을 공용 거래처 틀(PartnerDirectory)에 올린 어댑터. 기존 원장·기록 화면은 지우지 않고 틀의 탭에서 이어 준다(Strangler).
export type SalesPartnerSource = {
  readonly id?: string;
  readonly address: string;
  readonly bankAccountFileUrl?: string;
  readonly businessNumber?: string;
  readonly businessStatus?: string;
  readonly customerName: string;
  readonly email?: string;
  readonly grade: "A" | "B" | "C";
  readonly industry: string;
  readonly lastOrderDays: number;
  readonly memoCount: number;
  readonly monthlyRevenue: number;
  readonly phone?: string;
  readonly region: string;
  readonly representativeName?: string;
  readonly relationshipStatus?: string;
  readonly businessName?: string;
  readonly businessLicenseFileUrl?: string;
  readonly subBusinessNumber?: string;
  readonly taxInvoiceEmail?: string;
  readonly [key: string]: unknown;
};

function areaLabel(source: SalesPartnerSource) {
  if (!source.address?.trim()) return "주소 없음";
  if (source.deliveryTerritoryId) return "권역 연결";
  return source.outsideDeliveryArea === true ? "배송 권역 밖" : "미조회";
}

type Row = PartnerRow & { source: SalesPartnerSource; grade: string };

/** "n일 전 주문" → 날짜(한국 시간). 값이 없거나 비정상이면 비움. */
export function lastTradeDateFromDays(days: number, now: Date = new Date()): string | undefined {
  if (!Number.isFinite(days) || days < 0 || days > 3650) return undefined;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date(now.getTime() - days * 86_400_000));
}

export function SalesPartnerDirectory({ companyId = "", customers, onSelect, partnerPagesV2 = false, query, selectedId }: {
  companyId?: string;
  customers: readonly SalesPartnerSource[];
  onSelect?: (id: string) => void;
  partnerPagesV2?: boolean;
  query: (path: string, customerId?: string) => string;
  selectedId?: string;
}) {
  const [savedById, setSavedById] = useState<Record<string, SalesPartnerSource>>({});
  const [outsideOnly, setOutsideOnly] = useState(false);
  const rows = useMemo<Row[]>(() => customers.flatMap((original) => {
    const customer = original.id && savedById[original.id] ? savedById[original.id] : original;
    return customer.id && (!outsideOnly || areaLabel(customer) === "배송 권역 밖") ? [{
    id: customer.id, displayName: customer.customerName, businessName: customer.businessName, subBusinessNumber: customer.subBusinessNumber, businessNumber: customer.businessNumber, representativeName: customer.representativeName, phone: customer.phone,
    lastTradeDate: lastTradeDateFromDays(customer.lastOrderDays), monthAmount: customer.monthlyRevenue > 0 ? customer.monthlyRevenue * 10000 : null,
    status: customer.businessStatus === "closed" ? "폐업" : customer.businessStatus === "suspended" ? "휴업" : "거래중", grade: customer.grade, source: customer
    }] : [];
  }), [customers, savedById, outsideOnly]);
  // 매출처에서만 기본으로 보이는 열(등급 · 업종).
  const extraColumns = useMemo<CommonTableColumn<Row>[]>(() => [
    { key: "deliveryArea", label: "배송 권역", value: row => areaLabel(row.source), sortable: true, priority: 1 },
    { key: "grade", label: "등급", value: (row) => row.grade, sortable: true, priority: 2 },
    { key: "industry", label: "업종", value: (row) => row.source.industry, sortable: true, priority: 3 }
  ], []);
  const tabs = useMemo(() => ({
    info: (row: Row) => <><p className="mb-2 text-sm font-semibold">배송 권역 · {areaLabel(row.source)}</p>{partnerPagesV2 ? <div className="space-y-4"><PartnerProfileForm key={row.id} legacyCustomerSave onSave={async (value) => {
        const saved = await patchCustomerProfile(companyId, row.source, value);
        setSavedById((current) => ({ ...current, [row.id]: saved }));
      }} value={{
        displayName: row.displayName,
        isActive: row.source.relationshipStatus !== RELATIONSHIP_TERMINATED,
        businessNumber: row.businessNumber,
        representativeName: row.representativeName,
        address: row.source.address,
        taxInvoiceEmail: row.source.taxInvoiceEmail,
        contacts: [{ role: "대표", name: row.source.representativeName ?? "", phone: row.source.phone ?? "", email: row.source.email, isPrimary: true }]
      }} /><SalesPartnerDocuments bankAccountFileUrl={row.source.bankAccountFileUrl} businessLicenseFileUrl={row.source.businessLicenseFileUrl} /><StoreOwnerInvitationAction businessNumber={row.businessNumber} customerId={row.id} /><SalesPartnerProfileLinks customerId={row.id} query={query} /><CustomerOrderStatusCard key={row.id} customerId={row.id} /></div> : (
      <div className="space-y-2 text-sm">
        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[7rem_1fr]">
          <dt className="font-bold text-slate-500">주소</dt><dd>{row.source.address || "-"}</dd>
          <dt className="font-bold text-slate-500">연락처</dt><dd>{formatPhoneNumber(row.source.phone) || "-"}</dd>
          <dt className="font-bold text-slate-500">이메일</dt><dd>{row.source.email || "-"}</dd>
          <dt className="font-bold text-slate-500">업종</dt><dd>{row.source.industry || "-"}</dd>
        </dl>
        <StoreOwnerInvitationAction businessNumber={row.businessNumber} customerId={row.id} />
        <Link className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={query("/crm/timeline?section=ledger", row.id)}>원장에서 수정</Link>
        <CustomerOrderStatusCard key={row.id} customerId={row.id} />
      </div>
    )}</>,
    items: (row: Row) => <SalesPartnerPanel companyId={companyId} customerId={row.id} customerName={row.displayName} view="products" />,
    memo: (row: Row) => (
      <p className="text-sm text-slate-700">메모·상담 기록 {row.source.memoCount.toLocaleString("ko-KR")}건 <Link className="ml-2 font-bold text-teal-700 underline" href={query("/crm/timeline?section=history", row.id)}>기록 열기</Link></p>
    )
  }), [companyId, partnerPagesV2, query]);
  // S4 즐겨찾기 품목 탭: 회사에 켜져 있고 권한이 있을 때만 보인다(API가 판단).
  const [fixedItemsEnabled, setFixedItemsEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    fetchWithTimeout(`/api/customers/fixed-items?${new URLSearchParams({ companyId })}`, { cache: "no-store" }, 12000)
      .then((response) => { if (active) setFixedItemsEnabled(response.ok); })
      .catch(() => { if (active) setFixedItemsEnabled(false); });
    return () => { active = false; };
  }, [companyId]);
  const fixedTabs = useMemo(() => fixedItemsEnabled
    ? [{ id: "fixed", label: "즐겨찾기 품목(★)", render: (row: Row) => <CustomerFixedItemsTab companyId={companyId} customerId={row.id} key={row.id} /> }] : [], [companyId, fixedItemsEnabled]);
  // 영업 기능(타임라인 · 지도)은 매출처 상세의 추가 탭으로 남긴다.
  const extraTabs = useMemo(() => [
    { id: "sales", label: "영업 기록", render: (row: Row) => <Link className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={query("/crm/timeline?section=history", row.id)}>영업 타임라인 열기</Link> },
    { id: "map", label: "지도", render: () => <Link className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={query("/map")}>지도에서 보기</Link> }
  ], [query]);
  const traded = rows.filter((row) => (row.monthAmount ?? 0) > 0).length;
  const balancesAvailable = rows.some((row) => row.balance != null);
  const receivables = rows.filter((row) => (row.balance ?? 0) > 0).length;
  return <><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={outsideOnly} onChange={event => setOutsideOnly(event.target.checked)} />배송 권역 밖만 보기</label><Link className="maju-button-secondary inline-flex min-h-11 w-full items-center px-3 text-sm sm:w-auto" href={query("/partners/new-stores")}>새 매장 확인</Link></div><PartnerDirectory companyId={companyId} extraColumns={extraColumns} extraTabs={partnerPagesV2 ? fixedTabs : [...fixedTabs, ...extraTabs]} onSelect={onSelect} partnerPagesV2={partnerPagesV2} partnerType="customer" registerHref={query("/partners/register?type=customer")} rows={rows} selectedId={selectedId} summary={`매출처 ${rows.length.toLocaleString()}곳 · 이번 달 거래 ${traded.toLocaleString()}곳 · 미수 ${balancesAvailable ? `${receivables.toLocaleString()}곳` : "-"}`} tabs={tabs} uploadHref={query("/")} /></>;
}

export function StoreOwnerInvitationAction({ businessNumber, customerId }: { businessNumber?: string; customerId: string }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ url: string; expiresAt: string; message: string }>();
  const businessNumberReady = (businessNumber ?? "").replace(/\D/g, "").length === 10;

  useEffect(() => {
    let active = true;
    fetchWithTimeout("/api/store/accounts/provision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerId: "" })
    }, 12000)
      .then((response) => { if (active) setEnabled(response.status === 403); })
      .catch(() => { if (active) setEnabled(false); });
    return () => { active = false; };
  }, []);

  async function createInvitation() {
    if (!businessNumberReady || busy) return;
    setBusy(true);
    setResult(undefined);
    try {
      const response = await fetchWithTimeout("/api/store/accounts/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId })
      }, 12000);
      const payload = await response.json().catch(() => null);
      if (!response.ok || typeof payload?.activationUrl !== "string") {
        if (response.status === 404) setEnabled(false);
        throw new Error(response.status === 403
          ? "이 매장의 점주 초대 링크를 만들 권한이 없습니다."
          : "점주 초대 링크를 만들지 못했습니다. 잠시 후 다시 시도하세요.");
      }
      setResult({ url: payload.activationUrl, expiresAt: typeof payload.expiresAt === "string" ? payload.expiresAt : "", message: "초대 링크가 준비됐습니다. 점주에게 안전하게 전달해 주세요." });
    } catch (error) {
      setResult({ url: "", expiresAt: "", message: error instanceof Error ? error.message : "점주 초대 링크를 만들지 못했습니다." });
    } finally {
      setBusy(false);
    }
  }

  if (!enabled) return null;
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button className="maju-button-secondary min-h-11 px-3 text-xs sm:min-h-9" disabled={busy || !businessNumberReady} onClick={() => void createInvitation()} type="button">
          {busy ? "초대 링크 만드는 중..." : businessNumberReady ? "점주 초대" : "사업자번호 10자리 등록 후 초대"}
        </button>
        <p className="text-xs text-slate-600">기존 매장 정보를 바꾸지 않고 이 거래처에 연결합니다.</p>
      </div>
      {result ? <div className={result.url ? "text-teal-900" : "text-rose-800"} role={result.url ? "status" : "alert"}>
        <p className="text-xs font-bold">{result.message}</p>
        {result.url ? <div className="mt-2 flex flex-wrap gap-2"><input aria-label="점주 개통 링크" className="maju-input min-w-0 flex-1" onFocus={(event) => event.currentTarget.select()} readOnly value={result.url} /><CopyTextButton className="min-h-11" label="링크 복사" text={result.url} /></div> : null}
        {result.url && result.expiresAt ? <p className="mt-1 text-xs">{new Date(result.expiresAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}까지 유효합니다.</p> : null}
      </div> : null}
    </div>
  );
}

export function SalesPartnerProfileLinks({ customerId, query }: { customerId: string; query: (path: string, customerId?: string) => string }) {
  return <div className="flex flex-wrap gap-2"><Link className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={query("/crm/timeline?section=history", customerId)}>영업 기록 열기</Link><Link className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={query("/map")}>지도에서 보기</Link></div>;
}

export function SalesPartnerDocuments({ bankAccountFileUrl, businessLicenseFileUrl }: { bankAccountFileUrl?: string; businessLicenseFileUrl?: string }) {
  if (!businessLicenseFileUrl && !bankAccountFileUrl) return null;
  return <div className="space-y-2"><p className="text-xs font-bold text-slate-600">첨부 서류</p><div className="flex flex-wrap gap-2">{businessLicenseFileUrl ? <a className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={businessLicenseFileUrl} rel="noreferrer" target="_blank">사업자등록증 열기</a> : null}{bankAccountFileUrl ? <a className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={bankAccountFileUrl} rel="noreferrer" target="_blank">통장사본 열기</a> : null}</div></div>;
}

export function buildCustomerProfilePatch(source: SalesPartnerSource, value: PartnerProfileValue) {
  const contact = value.contacts?.[0];
  return {
    ...source,
    email: contact?.email,
    phone: contact?.phone,
    representativeName: value.representativeName,
    taxInvoiceEmail: value.taxInvoiceEmail,
    validateBusinessNumber: false
  };
}

async function patchCustomerProfile(companyId: string, source: SalesPartnerSource, value: PartnerProfileValue): Promise<SalesPartnerSource> {
  const response = await fetch("/api/customers", {
    body: JSON.stringify({ ...buildCustomerProfilePatch(source, value), companyId: companyId || undefined }),
    headers: { "Content-Type": "application/json" },
    method: "PATCH"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || "매출처 기본정보를 저장하지 못했습니다.");
  if (!payload.customer) throw new Error("저장된 매출처 정보를 확인하지 못했습니다.");
  return payload.customer;
}
