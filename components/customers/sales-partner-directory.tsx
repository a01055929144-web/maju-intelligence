"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { CommonTableColumn } from "@/components/common-data-table";
import { CustomerOrderStatusCard } from "@/components/customer-order-status-card";
import { SalesPartnerPanel } from "@/components/customers/sales-partner-panels";
import { PartnerDirectory } from "@/components/partners/partner-directory";
import { PartnerProfileForm, type PartnerProfileValue } from "@/components/partners/partner-profile-form";
import type { PartnerRow } from "@/domains/partner/directory";
import { RELATIONSHIP_TERMINATED } from "@/domains/customer/relationship-filter";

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

type Row = PartnerRow & { source: SalesPartnerSource; grade: string };

/** "n일 전 주문" → 날짜(한국 시간). 값이 없거나 비정상이면 비움. */
export function lastTradeDateFromDays(days: number, now: Date = new Date()): string | undefined {
  if (!Number.isFinite(days) || days < 0 || days > 3650) return undefined;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date(now.getTime() - days * 86_400_000));
}

export function SalesPartnerDirectory({ companyId = "", customers, partnerPagesV2 = false, query }: { companyId?: string; customers: readonly SalesPartnerSource[]; partnerPagesV2?: boolean; query: (path: string, customerId?: string) => string }) {
  const [savedById, setSavedById] = useState<Record<string, SalesPartnerSource>>({});
  const rows = useMemo<Row[]>(() => customers.flatMap((original) => {
    const customer = original.id && savedById[original.id] ? savedById[original.id] : original;
    return customer.id ? [{
    id: customer.id, displayName: customer.customerName, businessName: customer.businessName, subBusinessNumber: customer.subBusinessNumber, businessNumber: customer.businessNumber, representativeName: customer.representativeName, phone: customer.phone,
    lastTradeDate: lastTradeDateFromDays(customer.lastOrderDays), monthAmount: customer.monthlyRevenue > 0 ? customer.monthlyRevenue * 10000 : null,
    status: customer.businessStatus === "closed" ? "폐업" : customer.businessStatus === "suspended" ? "휴업" : "거래중", grade: customer.grade, source: customer
    }] : [];
  }), [customers, savedById]);
  // 매출처에서만 기본으로 보이는 열(등급 · 업종).
  const extraColumns = useMemo<CommonTableColumn<Row>[]>(() => [
    { key: "grade", label: "등급", value: (row) => row.grade, sortable: true, priority: 2 },
    { key: "industry", label: "업종", value: (row) => row.source.industry, sortable: true, priority: 3 }
  ], []);
  const tabs = useMemo(() => ({
    info: (row: Row) => partnerPagesV2 ? <div className="space-y-4"><PartnerProfileForm key={row.id} legacyCustomerSave onSave={async (value) => {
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
      }} /><SalesPartnerDocuments bankAccountFileUrl={row.source.bankAccountFileUrl} businessLicenseFileUrl={row.source.businessLicenseFileUrl} /><SalesPartnerProfileLinks customerId={row.id} query={query} /></div> : (
      <div className="space-y-2 text-sm">
        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[7rem_1fr]">
          <dt className="font-bold text-slate-500">주소</dt><dd>{row.source.address || "-"}</dd>
          <dt className="font-bold text-slate-500">연락처</dt><dd>{row.source.phone || "-"}</dd>
          <dt className="font-bold text-slate-500">이메일</dt><dd>{row.source.email || "-"}</dd>
          <dt className="font-bold text-slate-500">업종</dt><dd>{row.source.industry || "-"}</dd>
        </dl>
        <Link className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={query("/crm/timeline?section=ledger", row.id)}>원장에서 수정</Link>
        <CustomerOrderStatusCard customerId={row.id} />
      </div>
    ),
    items: (row: Row) => <SalesPartnerPanel companyId={companyId} customerId={row.id} customerName={row.displayName} view="products" />,
    memo: (row: Row) => (
      <p className="text-sm text-slate-700">메모·상담 기록 {row.source.memoCount.toLocaleString("ko-KR")}건 <Link className="ml-2 font-bold text-teal-700 underline" href={query("/crm/timeline?section=history", row.id)}>기록 열기</Link></p>
    )
  }), [companyId, partnerPagesV2, query]);
  // 영업 기능(타임라인 · 지도)은 매출처 상세의 추가 탭으로 남긴다.
  const extraTabs = useMemo(() => [
    { id: "sales", label: "영업 기록", render: (row: Row) => <Link className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={query("/crm/timeline?section=history", row.id)}>영업 타임라인 열기</Link> },
    { id: "map", label: "지도", render: () => <Link className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={query("/map")}>지도에서 보기</Link> }
  ], [query]);
  const traded = rows.filter((row) => (row.monthAmount ?? 0) > 0).length;
  const balancesAvailable = rows.some((row) => row.balance != null);
  const receivables = rows.filter((row) => (row.balance ?? 0) > 0).length;
  return <><div className="mb-3 flex justify-end"><Link className="maju-button-secondary inline-flex min-h-11 items-center px-3 text-sm" href={query("/partners/new-stores")}>새 매장 확인</Link></div><PartnerDirectory companyId={companyId} extraColumns={extraColumns} extraTabs={partnerPagesV2 ? [] : extraTabs} partnerPagesV2={partnerPagesV2} partnerType="customer" registerHref={query("/partners/register?type=customer")} rows={rows} summary={`매출처 ${rows.length.toLocaleString()}곳 · 이번 달 거래 ${traded.toLocaleString()}곳 · 미수 ${balancesAvailable ? `${receivables.toLocaleString()}곳` : "-"}`} tabs={tabs} uploadHref={query("/")} /></>;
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
