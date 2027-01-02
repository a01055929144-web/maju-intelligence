"use client";
import { LinkedBusinessList } from "@/components/linked-business-list";

import { CUSTOMER_MASTER_FETCH_LIMIT } from "@/lib/store/01-customer-master-select";
import { hasBusinessNumber, readRelatedPlaces, type Place } from "@/domains/customer/related-customer-places";
import { Button } from "@/components/ui/button";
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

export function SalesPartnerDirectory({ companyId = "", customers, onReload, onSelect, partnerPagesV2 = false, query, selectedId }: {
  companyId?: string;
  customers: readonly SalesPartnerSource[];
  onReload?: () => void;
  onSelect?: (id: string) => void;
  partnerPagesV2?: boolean;
  query: (path: string, customerId?: string) => string;
  selectedId?: string;
}) {
  const [savedById, setSavedById] = useState<Record<string, SalesPartnerSource>>({});
  const [unknownOnly, setUnknownOnly] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState("");
  async function checkSelected(ids: string[]) {
    if (checking || !ids.length || ids.length > 300) return;
    setChecking(true);
    setNotice("");
    try {
      const response = await fetch("/api/customer/business-status", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId: companyId || undefined, customerIds: ids })
      });
      if (!response.ok) {
        setNotice(response.status === 403 ? "조회 권한이 없습니다." : response.status === 501 ? "사업자 조회 설정을 확인하세요." : "국세청 조회 실패(잠시 후 다시)");
        return;
      }
      const result = await response.json();
      if (!result?.configured || ![result.checked, result.updated, result.skippedNoBusinessNumber, result.apiFailures].every(Number.isSafeInteger)) throw new Error();
      if (result.apiFailures > 0 && result.updated === 0) {
        setNotice(`국세청 조회 실패(잠시 후 다시) · 성공 0건 · 실패 ${result.apiFailures}개 번호 · 번호 없음·오류 ${result.skippedNoBusinessNumber}곳`);
        return;
      }
      const remaining = ids.length - result.updated - result.skippedNoBusinessNumber;
      setNotice(`선택 ${ids.length}곳 · 갱신 ${result.updated}곳 · 신규 폐업 ${result.closed?.length ?? 0}곳 · 번호 없음·오류 ${result.skippedNoBusinessNumber}곳 · 조회 실패 ${result.apiFailures}개 번호 · 미처리 ${remaining}곳${remaining ? " · 미확인 거래처를 다시 선택해 주세요." : ""}`);
      if (result.updated) onReload?.();
    } catch {
      setNotice("국세청 조회 실패(잠시 후 다시)");
    } finally {
      setChecking(false);
    }
  }
  const [outsideOnly, setOutsideOnly] = useState(false);
  const rows = useMemo<Row[]>(() => customers.flatMap((original) => {
    const customer = original.id && savedById[original.id] ? savedById[original.id] : original;
    return customer.id && (!unknownOnly || !customer.businessStatus || ["확인 필요", "미확인"].includes(customer.businessStatus)) && (!outsideOnly || areaLabel(customer) === "배송 권역 밖") ? [{
    id: customer.id, displayName: customer.customerName, businessName: customer.businessName, subBusinessNumber: customer.subBusinessNumber, businessNumber: customer.businessNumber, representativeName: customer.representativeName, phone: customer.phone,
    lastTradeDate: lastTradeDateFromDays(customer.lastOrderDays), monthAmount: customer.monthlyRevenue > 0 ? customer.monthlyRevenue * 10000 : null,
    status: customer.businessStatus === "closed" ? "폐업" : customer.businessStatus === "suspended" ? "휴업" : "거래중", grade: customer.grade, source: customer
    }] : [];
  }), [customers, savedById, outsideOnly, unknownOnly]);
  // 매출처에서만 기본으로 보이는 열(등급 · 업종).
  const extraColumns = useMemo<CommonTableColumn<Row>[]>(() => [
    { key: "businessStatus", label: "사업자 상태", value: row => row.source.businessStatus || "미확인", priority: 1 },
    { key: "deliveryArea", label: "배송 권역", value: row => areaLabel(row.source), sortable: true, priority: 1 },
    { key: "grade", label: "등급", value: (row) => row.grade, sortable: true, priority: 2 },
    { key: "industry", label: "업종", value: (row) => row.source.industry, sortable: true, priority: 3 }
  ], []);
  const tabs = useMemo(() => ({
    info: (row: Row) => <><RecentLedgerLink key={JSON.stringify([companyId, row.id])} companyId={companyId} customerId={row.id} /><p className="mb-2 text-sm font-semibold">배송 권역 · {areaLabel(row.source)}</p>{partnerPagesV2 ? <div className="space-y-4"><PartnerProfileForm key={row.id} legacyCustomerSave onSave={async (value) => {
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
      }} /><SalesPartnerDocuments bankAccountFileUrl={row.source.bankAccountFileUrl} businessLicenseFileUrl={row.source.businessLicenseFileUrl} /><StoreOwnerInvitationAction businessNumber={row.businessNumber} customerId={row.id} /><SalesPartnerProfileLinks customerId={row.id} query={query} /><LinkedBusinessList customerId={row.id} /><CustomerOrderStatusCard key={row.id} customerId={row.id} /></div> : (
      <div className="space-y-2 text-sm">
        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[7rem_1fr]">
          <dt className="font-bold text-slate-500">주소</dt><dd>{row.source.address || "-"}</dd>
          <dt className="font-bold text-slate-500">연락처</dt><dd>{formatPhoneNumber(row.source.phone) || "-"}</dd>
          <dt className="font-bold text-slate-500">이메일</dt><dd>{row.source.email || "-"}</dd>
          <dt className="font-bold text-slate-500">업종</dt><dd>{row.source.industry || "-"}</dd>
        </dl>
        <StoreOwnerInvitationAction businessNumber={row.businessNumber} customerId={row.id} />
        <Link className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={query("/crm/timeline?section=ledger", row.id)}>원장에서 수정</Link>
        <LinkedBusinessList customerId={row.id} /><CustomerOrderStatusCard key={row.id} customerId={row.id} />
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
  const placesTab = {
    id: "same-business", label: "같은 사업자", render: (row: Row) => {
      return <RelatedPlaces key={JSON.stringify([companyId, row.id, row.source.businessNumber, row.source.subBusinessNumber, row.source.customerName, row.source.address])} companyId={companyId} current={row.source} />;
    },
  };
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
  return <><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={outsideOnly} onChange={event => setOutsideOnly(event.target.checked)} />배송 권역 밖만 보기</label>
    <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={unknownOnly} onChange={event => setUnknownOnly(event.target.checked)} />사업자 미확인만 보기</label><Link className="maju-button-secondary inline-flex min-h-11 w-full items-center px-3 text-sm sm:w-auto" href={query("/partners/new-stores")}>새 매장 확인</Link></div>
    {notice && <p role="status" className="mb-2 break-keep text-sm">{notice}</p>}
    <PartnerDirectory key={JSON.stringify([companyId, outsideOnly, unknownOnly])} selectionToolbar={ids => <div className="flex flex-wrap items-center gap-2 border-b p-3">
      <span className="text-sm">필터 안 선택 {ids.length}곳{ids.length > 300 && " · 300곳까지 선택하세요"}</span>
      <Button className="min-h-11" type="button" disabled={checking || !ids.length || ids.length > 300} onClick={() => void checkSelected(ids)}>{checking ? "조회 중…" : "선택한 거래처 조회"}</Button>
    </div>} companyId={companyId} extraColumns={extraColumns} extraTabs={[...fixedTabs, placesTab, ...(partnerPagesV2 ? [] : extraTabs)]} onSelect={onSelect} partnerPagesV2={partnerPagesV2} partnerType="customer" registerHref={query("/partners/register?type=customer")} rows={rows} selectedId={selectedId} summary={`매출처 ${rows.length.toLocaleString()}곳 · 이번 달 거래 ${traded.toLocaleString()}곳 · 미수 ${balancesAvailable ? `${receivables.toLocaleString()}곳` : "-"}`} tabs={tabs} uploadHref={query("/")} /></>;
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

function RelatedPlaces({ companyId, current }: { companyId: string; current: Place }) {
  const [places, setPlaces] = useState<Place[] | null>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!hasBusinessNumber(current)) return;
    let active = true;
    void readRelatedPlaces(current, CUSTOMER_MASTER_FETCH_LIMIT, async offset => {
      if (!active) throw new Error();
      const params = new URLSearchParams({ companyId, offset: String(offset) });
      const response = await fetchWithTimeout(`/api/customers?${params}`, { cache: "no-store" }, 12000);
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!Array.isArray(data.customers) || typeof data.truncated !== "boolean") throw new Error();
      return data;
    }).then(items => { if (active) setPlaces(items); }).catch(() => { if (active) setPlaces(null); });
    return () => { active = false; };
  }, [companyId, current, retry]);

  if (!hasBusinessNumber(current)) return <p className="text-sm">사업자번호를 확인해 주세요.</p>;
  if (places === undefined) return <p role="status">같은 사업자의 거래처를 찾고 있습니다.</p>;
  if (!places) return <div role="alert">거래처를 불러오지 못했습니다. <Button type="button" size="touch" variant="outline" onClick={() => { setPlaces(undefined); setRetry(value => value + 1); }}>다시 시도</Button></div>;
    if (!places.length) return <p className="text-sm">조회 가능한 거래처 중 같은 사업자번호로 등록된 다른 거래처가 없습니다.</p>;
  return (
    <section aria-label="같은 사업자번호의 다른 거래처" className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">같은 사업자번호의 다른 거래처 · {places.length}곳</h3>
      <ul className="divide-y">
        {places.map(place => (
          <li key={place.id} className="space-y-1 break-words py-3 text-sm">
            <strong>{place.customerName}</strong>
            <p>종사업장번호 {place.subBusinessNumber || "미등록"}</p>
            <p>{place.address || "주소 미등록"}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RecentLedgerLink({ companyId, customerId }: { companyId: string; customerId: string }) {
  const [href, setHref] = useState("");
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ companyId, customerId });
    void fetchWithTimeout(`/api/customers/recent-ledger?${params}`, { cache: "no-store" }, 12000)
      .then(async response => {
        if (!response.ok) return;
        const result = await response.json();
        if (active && result.href?.startsWith("/operations/documents/ledger/print?")) setHref(result.href);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [companyId, customerId]);

  return href ? (
    <Link className="maju-button-secondary mb-3 inline-flex min-h-11 items-center px-3 text-sm" href={href} prefetch={false}>
      최근 원장
    </Link>
  ) : null;
}
