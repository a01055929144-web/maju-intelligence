"use client";
import { SupplierMatchReview } from "@/components/supplier-match-review";

import { formatWon } from "@/domains/shared/money";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Plus, Save, Trash2 } from "lucide-react";
import { CommonDataTable, type CommonTableColumn } from "@/components/common-data-table";
import { PartnerDirectory } from "@/components/partners/partner-directory";
import { PartnerProfileForm } from "@/components/partners/partner-profile-form";
import type { PartnerRow } from "@/domains/partner/directory";
import type { ProductSupplierDirectory, ProductSupplierSummary } from "@/lib/product-suppliers";

const money = (value: number) => formatWon(Math.round(value));
const date = (value?: string) => value ? new Date(value).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" }) : "없음";
const businessNumber = (value?: string) => {
  const digits = (value || "").replace(/[^0-9]/g, "").slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
};

export function ProductSupplierWorkspace({ companyId = "", data, canReviewMatches = false, reviewMatches = false, loadError = "", partnerContactsV2 = false, partnerPagesV2 = false }: { companyId?: string; data: ProductSupplierDirectory; canReviewMatches?: boolean; reviewMatches?: boolean; loadError?: string; partnerContactsV2?: boolean; partnerPagesV2?: boolean }) {
  const [suppliers, setSuppliers] = useState(data.suppliers);
  const uploadHref = companyId ? `/revenue/pricing?companyId=${encodeURIComponent(companyId)}` : "/revenue/pricing"; // 매입처 가격 파일은 매입가 반영에서 올린다(2149)
  const productColumns = useMemo<CommonTableColumn<ProductSupplierDirectory["products"][number]>[]>(() => [
    { key: "name", label: "매입 상품", value: (row) => row.rawName, sortable: true },
    { key: "spec", label: "규격·단위", value: (row) => `${row.rawSpec || "-"} · ${row.rawUnit || "-"}` },
    { key: "cost", label: "최신 원가", value: (row) => row.latestCost ?? "", render: (row) => (row.latestCost == null ? "-" : money(row.latestCost)), align: "right", sortable: true },
    { key: "status", label: "원가 상태", value: (row) => (row.costConfirmed ? "확정" : "확인 필요"), render: (row) => (row.costConfirmed ? <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><CheckCircle2 className="h-4 w-4" />확정</span> : <span className="font-bold text-amber-700">확인 필요</span>) },
    { key: "matched", label: "연결 마스터 상품", value: (row) => row.matchedCatalogName || "미연결", render: (row) => row.matchedCatalogName || <span className="text-slate-400">미연결</span> },
    { key: "seen", label: "관측일", value: (row) => row.lastSeenDate || "", render: (row) => date(row.lastSeenDate), sortable: true },
  ], []);
  const historyColumns = useMemo<CommonTableColumn<ProductSupplierDirectory["costHistory"][number]>[]>(() => [
    { key: "date", label: "날짜", value: (row) => row.priceDate, sortable: true },
    { key: "name", label: "상품", value: (row) => row.productName, sortable: true },
    { key: "price", label: "원가", value: (row) => row.purchasePrice, render: (row) => money(row.purchasePrice), align: "right", sortable: true },
  ], []);
  const importColumns = useMemo<CommonTableColumn<ProductSupplierDirectory["imports"][number]>[]>(() => [
    { key: "date", label: "업로드일", value: (row) => row.completedAt || row.createdAt, render: (row) => date(row.completedAt || row.createdAt), sortable: true },
    { key: "file", label: "파일", value: (row) => row.fileName },
    { key: "status", label: "상태", value: (row) => row.status },
    { key: "rows", label: "행 수", value: (row) => row.totalRows, render: (row) => row.totalRows.toLocaleString(), align: "right", sortable: true },
  ], []);
  // CC-73: 매출처와 같은 공용 거래처 틀(PartnerDirectory). 기존 기본정보 폼·상품 표·이력 표는 지우지 않고 틀의 탭 안으로 옮겼다.
  const rows = useMemo<Array<PartnerRow & { supplier: ProductSupplierSummary }>>(() => suppliers.map((supplier) => ({
    id: supplier.id, displayName: supplier.name, businessNumber: supplier.businessNumber, representativeName: supplier.representativeName,
    phone: supplier.contactPhone, lastTradeDate: supplier.latestImportAt ? date(supplier.latestImportAt) : undefined, status: supplier.isActive ? "활성" : "비활성", supplier
  })), [suppliers]);
  const tabs = useMemo(() => ({
    info: (row: PartnerRow & { supplier: ProductSupplierSummary }) => partnerPagesV2 ? (
      <div className="space-y-4"><PartnerProfileForm key={row.id} legacySupplierSave onSave={async (value) => {
        const contact = value.contacts?.[0];
        const saved = await patchSupplierProfile(companyId, row.id, {
          aliases: value.supplierAliases?.split(/\r?\n/).map(name => name.trim()).filter(Boolean),
          address: value.address,
          addressDetail: value.addressDetail,
          businessNumber: value.businessNumber,
          representativeName: value.representativeName,
          contactName: contact?.name,
          contactPhone: contact?.phone,
          contactEmail: contact?.email,
          displayName: value.displayName,
          isActive: value.isActive,
          paymentTerms: value.paymentTerms,
          memo: value.memo,
          taxInvoiceEmail: value.taxInvoiceEmail
        });
        setSuppliers((current) => current.map((item) => item.id === saved.id ? { ...item, ...saved } : item));
      }} value={{
        supplierAliases: row.supplier.aliases?.join("\n"),
        address: row.supplier.address,
        addressDetail: row.supplier.addressDetail,
        displayName: row.displayName,
        isActive: row.supplier.isActive,
        businessNumber: row.businessNumber,
        representativeName: row.representativeName,
        paymentTerms: row.supplier.paymentTerms,
        memo: row.supplier.memo,
        taxInvoiceEmail: row.supplier.taxInvoiceEmail,
        contacts: [{ role: "담당자", name: row.supplier.contactName ?? "", phone: row.supplier.contactPhone ?? "", email: row.supplier.contactEmail, isPrimary: true }]
      }} /><SupplierDocuments businessLicenseFileUrl={row.supplier.businessLicenseFileUrl} />{partnerContactsV2 ? <SupplierContactsPanel companyId={companyId} supplier={row.supplier} /> : null}</div>
    ) : <div className="space-y-4"><SupplierProfileCard companyId={companyId} key={row.id} onSaved={(saved) => setSuppliers((current) => current.map((item) => (item.id === saved.id ? { ...item, ...saved } : item)))} supplier={row.supplier} />{partnerContactsV2 ? <SupplierContactsPanel companyId={companyId} supplier={row.supplier} /> : null}</div>,
    items: (row: PartnerRow & { supplier: ProductSupplierSummary }) => (
      <div className="space-y-4">
        <p className="text-xs font-semibold text-slate-500">{row.displayName} · 매입 상품 {row.supplier.productCount.toLocaleString()}개 · 원가 확정률 {row.supplier.confirmedCostRate}%</p>
        <CommonDataTable phoneCards="compact" columns={productColumns} emptyMessage="조건에 맞는 매입 상품이 없습니다." filename="매입상품.csv" rowKey={(item) => item.id} rows={data.products.filter((item) => item.supplierId === row.id)} selectable={false} settingsKey="supplier-products" />
        <h4 className="text-sm font-black text-slate-900">원가 이력</h4>
        <CommonDataTable phoneCards="compact" columns={historyColumns} emptyMessage="저장된 원가 이력이 없습니다." filename="원가이력.csv" rowKey={(item) => item.id} rows={data.costHistory.filter((item) => item.supplierId === row.id)} selectable={false} settingsKey="supplier-cost-history" />
      </div>
    ),
    memo: (row: PartnerRow & { supplier: ProductSupplierSummary }) => (
      <p className="whitespace-pre-wrap text-sm text-slate-700">{row.supplier.memo?.trim() || "메모가 없습니다."}<span className="mt-2 block text-xs text-slate-500">메모는 [기본 정보]에서 수정합니다.</span></p>
    )
  }), [companyId, data.costHistory, data.products, historyColumns, partnerContactsV2, partnerPagesV2, productColumns]);
  const extraTabs = useMemo(() => [{
    id: "imports", label: "업로드 이력",
    render: (row: PartnerRow) => <CommonDataTable phoneCards="compact" columns={importColumns} emptyMessage="저장된 업로드 이력이 없습니다." filename="업로드이력.csv" rowKey={(item) => item.id} rows={data.imports.filter((item) => item.supplierId === row.id)} selectable={false} settingsKey="supplier-imports" />
  }], [data.imports, importColumns]);

  return (
    <div className="space-y-4">
      {partnerPagesV2 ? null : <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="활성 매입처" value={`${suppliers.filter((item) => item.isActive).length}곳`} />
        <Metric label="매입 상품" value={`${data.products.length.toLocaleString()}개`} />
        <Metric label="원가 비교 가능" value={`${data.comparisons.length.toLocaleString()}개 품목`} />
      </div>}
      {canReviewMatches && !loadError && <SupplierMatchReview initialOpen={reviewMatches} companyId={companyId} products={data.products} suppliers={suppliers} />}
      <PartnerDirectory companyId={companyId} extraTabs={partnerPagesV2 ? [] : extraTabs} loadError={loadError} partnerPagesV2={partnerPagesV2} partnerType="supplier" registerHref={`/partners/register?type=supplier${companyId ? `&companyId=${encodeURIComponent(companyId)}` : ""}`} rows={rows} summary={`매입처 ${suppliers.length.toLocaleString()}곳 · 매입 상품 ${data.products.length.toLocaleString()}개 · 원가 비교 가능 ${data.comparisons.length.toLocaleString()}개`} tabs={tabs} uploadHref={uploadHref} />
    </div>
  );
}

type SupplierContact = { id: string; role: string; name: string; phone?: string; email?: string; memo?: string; isPrimary: boolean };

function SupplierContactsPanel({ companyId, supplier }: { companyId: string; supplier: ProductSupplierSummary }) {
  const [contacts, setContacts] = useState<SupplierContact[]>([]);
  const [form, setForm] = useState({ role: "담당자", name: "", phone: "", email: "", memo: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setMessage("");
    const query = companyId ? `?companyId=${encodeURIComponent(companyId)}` : "";
    void fetch(`/api/product-suppliers/${supplier.id}/contacts${query}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || "추가 연락처를 불러오지 못했습니다.");
        if (active) setContacts(payload.contacts || []);
      })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "추가 연락처를 불러오지 못했습니다."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [companyId, supplier.id]);

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/product-suppliers/${supplier.id}/contacts`, {
        body: JSON.stringify({ ...form, companyId: companyId || undefined }),
        headers: { "Content-Type": "application/json" },
        method: "POST"
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "추가 연락처를 등록하지 못했습니다.");
      setContacts((current) => [...current, payload.contact]);
      setForm({ role: "담당자", name: "", phone: "", email: "", memo: "" });
      setMessage("추가 연락처를 등록했습니다.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "추가 연락처를 등록하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (contact: SupplierContact) => {
    setSaving(true);
    setMessage("");
    try {
      const query = companyId ? `?companyId=${encodeURIComponent(companyId)}` : "";
      const response = await fetch(`/api/product-suppliers/${supplier.id}/contacts/${contact.id}${query}`, { method: "DELETE" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "추가 연락처를 삭제하지 못했습니다.");
      setContacts((current) => current.filter((item) => item.id !== contact.id));
      setMessage("추가 연락처를 삭제했습니다.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "추가 연락처를 삭제하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const secondary = contacts.filter((contact) => !contact.isPrimary);
  return (
    <section aria-label="추가 연락처" className="maju-section-card">
      <div className="maju-card-header">
        <h3 className="maju-section-title">추가 연락처</h3>
        <p className="mt-1 maju-muted-label">대표 연락처는 위 기본정보에서 수정하고, 직원별 연락처는 여기에서 관리합니다.</p>
      </div>
      <div className="space-y-3 border-t border-slate-100 p-4">
        <div className="rounded-lg bg-slate-50 p-3 text-sm">
          <p className="font-bold text-slate-900">대표 연락처</p>
          <p className="mt-1 text-slate-600">{[supplier.contactName, supplier.contactPhone, supplier.contactEmail].filter(Boolean).join(" · ") || "등록된 대표 연락처가 없습니다."}</p>
        </div>
        {loading ? <p className="text-sm text-slate-500">추가 연락처를 불러오는 중입니다.</p> : secondary.length ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {secondary.map((contact) => <li className="rounded-lg border border-slate-200 p-3" key={contact.id}>
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-bold text-slate-900">{contact.name} <span className="text-xs text-slate-500">{contact.role}</span></p><p className="mt-1 text-sm text-slate-600">{[contact.phone, contact.email].filter(Boolean).join(" · ") || "연락처 없음"}</p>{contact.memo ? <p className="mt-1 text-xs text-slate-500">{contact.memo}</p> : null}</div>
                <button aria-label={`${contact.name} 연락처 삭제`} className="rounded-lg p-2 text-rose-700 hover:bg-rose-50" disabled={saving} onClick={() => void remove(contact)} type="button"><Trash2 className="h-4 w-4" /></button>
              </div>
            </li>)}
          </ul>
        ) : <p className="text-sm text-slate-500">등록된 추가 연락처가 없습니다.</p>}
        <form className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2" onSubmit={add}>
          <input aria-label="추가 연락처 이름" className="maju-input" maxLength={100} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="이름 (필수)" required value={form.name} />
          <input aria-label="추가 연락처 역할" className="maju-input" maxLength={50} onChange={(event) => setForm({ ...form, role: event.target.value })} placeholder="역할" value={form.role} />
          <input aria-label="추가 연락처 전화" className="maju-input" maxLength={30} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="전화" value={form.phone} />
          <input aria-label="추가 연락처 이메일" className="maju-input" maxLength={254} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="이메일" type="email" value={form.email} />
          <input aria-label="추가 연락처 메모" className="maju-input sm:col-span-2" maxLength={500} onChange={(event) => setForm({ ...form, memo: event.target.value })} placeholder="메모" value={form.memo} />
          <button className="maju-button-secondary sm:col-span-2" disabled={saving || !form.name.trim()} type="submit"><Plus className="h-4 w-4" /> {saving ? "처리 중" : "추가 연락처 등록"}</button>
        </form>
        {message ? <p className="text-sm font-semibold text-slate-700" role="status">{message}</p> : null}
      </div>
    </section>
  );
}

export function SupplierDocuments({ businessLicenseFileUrl }: { businessLicenseFileUrl?: string }) {
  if (!businessLicenseFileUrl) return null;
  return <div className="space-y-2"><p className="text-xs font-bold text-slate-600">첨부 서류</p><a className="maju-button-secondary inline-flex min-h-11 px-3 text-xs sm:min-h-9" href={businessLicenseFileUrl} rel="noreferrer" target="_blank">사업자등록증 열기</a></div>;
}

function SupplierProfileCard({
  companyId,
  onSaved,
  supplier
}: {
  companyId: string;
  onSaved: (supplier: ProductSupplierSummary) => void;
  supplier: ProductSupplierSummary;
}) {
  const [form, setForm] = useState({
    aliases: supplier.aliases?.join("\n"),
    businessNumber: businessNumber(supplier.businessNumber),
    contactEmail: supplier.contactEmail || "",
    contactName: supplier.contactName || "",
    contactPhone: supplier.contactPhone || "",
    memo: supplier.memo || "",
    paymentTerms: supplier.paymentTerms || "",
    representativeName: supplier.representativeName || ""
  });
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const update = (key: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setMessage("");
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      onSaved(await patchSupplierProfile(companyId, supplier.id, { ...form, aliases: form.aliases?.split(/\r?\n/).map(name => name.trim()).filter(Boolean) }));
      setMessage("저장했습니다.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "매입처 기본정보를 저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="maju-section-card">
      <form onSubmit={save}>
        <div className="maju-card-header flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-teal-700">SUPPLIER PROFILE</p>
            <h2 className="maju-section-title">{supplier.name} 기본정보</h2>
            <p className="mt-1 maju-muted-label">계약과 정산에 필요한 매입처 정보를 관리합니다.</p>
          </div>
          <button className="maju-button-primary" disabled={saving} type="submit">
            <Save className="h-4 w-4" /> {saving ? "저장 중" : "기본정보 저장"}
          </button>
        </div>
        <div className="grid gap-4 border-t border-slate-100 p-4 md:grid-cols-2 xl:grid-cols-3">
          {form.aliases !== undefined && <ProfileField label="매입 파일 별칭" hint="한 줄에 하나">
            <textarea className="maju-input w-full" disabled={saving} onChange={event => update("aliases", event.target.value)} value={form.aliases} />
          </ProfileField>}
          <ProfileField label="사업자등록번호" hint="숫자 10자리">
            <input
              className="maju-input w-full"
              inputMode="numeric"
              maxLength={12}
              onChange={(event) => update("businessNumber", businessNumber(event.target.value))}
              placeholder="000-00-00000"
              value={form.businessNumber}
            />
          </ProfileField>
          <ProfileField label="대표자">
            <input className="maju-input w-full" maxLength={100} onChange={(event) => update("representativeName", event.target.value)} value={form.representativeName} />
          </ProfileField>
          <ProfileField label="담당자">
            <input className="maju-input w-full" maxLength={100} onChange={(event) => update("contactName", event.target.value)} value={form.contactName} />
          </ProfileField>
          <ProfileField label="담당자 연락처">
            <input className="maju-input w-full" maxLength={30} onChange={(event) => update("contactPhone", event.target.value)} value={form.contactPhone} />
          </ProfileField>
          <ProfileField label="담당자 이메일">
            <input className="maju-input w-full" maxLength={254} onChange={(event) => update("contactEmail", event.target.value)} type="email" value={form.contactEmail} />
          </ProfileField>
          <ProfileField label="결제 조건">
            <input className="maju-input w-full" maxLength={500} onChange={(event) => update("paymentTerms", event.target.value)} placeholder="예: 월말 마감, 익월 10일 지급" value={form.paymentTerms} />
          </ProfileField>
          <div className="md:col-span-2 xl:col-span-3">
            <ProfileField label="메모">
              <textarea className="maju-input min-h-24 w-full resize-y py-3" maxLength={4000} onChange={(event) => update("memo", event.target.value)} value={form.memo} />
            </ProfileField>
          </div>
          {message ? (
            <p className={`md:col-span-2 xl:col-span-3 text-sm font-semibold ${message === "저장했습니다." ? "text-emerald-700" : "text-rose-700"}`} role="status">
              {message}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}

async function patchSupplierProfile(companyId: string, supplierId: string, body: object): Promise<ProductSupplierSummary> {
  const response = await fetch(`/api/product-suppliers/${supplierId}`, {
    body: JSON.stringify({ ...body, companyId: companyId || undefined }),
    headers: { "Content-Type": "application/json" },
    method: "PATCH"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || "매입처 기본정보를 저장하지 못했습니다.");
  return payload.supplier;
}

function ProfileField({ children, hint, label }: { children: React.ReactNode; hint?: string; label: string }) {
  return (
    <label className="block space-y-2">
      <span className="flex items-center justify-between gap-2 text-xs font-bold text-slate-600">
        {label}{hint ? <span className="font-medium text-slate-400">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold text-slate-500">{label}</p><p className="mt-1 text-2xl font-black text-slate-950">{value}</p></div>; }

