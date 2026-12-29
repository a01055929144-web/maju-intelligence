"use client";
import { IconActionButton } from "@/components/ui/icon-action-button";
import { deliveryGuide, type HolidayRule } from "@/domains/order/order-rules";
import { MoneyInput } from "@/components/money-input";
import { PAYMENT_DUE_RULE_OPTIONS, type PaymentDueRule } from "@/domains/order/payment-due";

import { useCallback, useEffect, useState } from "react";
import { Button } from "./ui/button";
import { SearchInput } from "./ui/search-input";

type Rule = {
  delivery_weekdays?: number[] | null;
  cutoff_days_before?: number | null;
  cutoff_time?: string | null;
  minimum_amount?: number | null;
  minimum_policy?: "block" | "fee" | "notice" | null;
  delivery_fee?: number | null;
  payment_due_rule?: PaymentDueRule | null;
};
type Territory = { id: string; name: string; is_active: boolean };
type Customer = { id: string; customer_name: string; delivery_territory_id: string | null };
type Holiday = { id: string; territory_id: string | null; kind: "weekly" | "fixed" | "date";
  weekday: number | null; month: number | null; day: number | null; holiday_date: string | null; label: string };
type SettingsResponse = { settings: Rule & { notice?: string; market_price_notice?: string; show_storefront_price_direction?: boolean } | null;
  priceDirectionAvailable?: boolean; companyWeekdays?: number[]; previewAt?: string;
  territories: Territory[]; territoryRules: (Rule & { territory_id: string })[];
  holidays: Holiday[] };
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const defaultRule: Rule = { delivery_weekdays: [1, 2, 3, 4, 5, 6], cutoff_days_before: 1,
  cutoff_time: "22:00", minimum_amount: 0, minimum_policy: "notice", delivery_fee: 0 };

function numberOrNull(value: string) { return value === "" ? null : Number(value); }

function PolicyFields({ value, onChange, inherit = false, weekdaysNote }: {
  value: Rule; onChange: (next: Rule) => void; inherit?: boolean;
  /** 회사 기본값에는 배송 요일 저장 칸이 없다 — 체크박스 대신 어디서 정하는지 안내한다. */
  weekdaysNote?: string;
}) {
  const weekdays = value.delivery_weekdays ?? [];
  return <div className="grid gap-3 md:grid-cols-3">
    {weekdaysNote ? <p className="md:col-span-3 text-xs font-semibold text-slate-600">{weekdaysNote}</p> : <fieldset className="md:col-span-3">
      <legend className="mb-1 text-xs font-black text-slate-600">배송 요일</legend>
      {inherit && <button className="maju-button-secondary mr-2 h-8 px-3 text-xs" type="button"
        onClick={() => onChange({ ...value, delivery_weekdays: null })}>권역 값 사용</button>}
      <div className="inline-flex flex-wrap gap-1">
        {DAYS.map((label, day) => <label key={day} className="flex h-8 items-center gap-1 rounded-md border border-slate-200 px-3 text-xs font-bold">
          <input type="checkbox" checked={weekdays.includes(day)} onChange={() => {
            const next = weekdays.includes(day) ? weekdays.filter((item) => item !== day) : [...weekdays, day].sort();
            onChange({ ...value, delivery_weekdays: next });
          }} />{label}</label>)}
      </div>
    </fieldset>}
    <label className="text-xs font-black text-slate-600">마감일
      <select aria-label="마감일" className="mt-1 w-full min-h-[44px] rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" value={value.cutoff_days_before ?? ""}
        onChange={(event) => onChange({ ...value, cutoff_days_before: numberOrNull(event.target.value) })}>
        {inherit && <option value="">상위 설정 사용</option>}
        <option value="0">배송 당일</option><option value="1">배송 1일 앞</option><option value="2">2일 전</option>
      </select>
    </label>
    <label className="text-xs font-black text-slate-600">마감 시각
      <input className="mt-1 w-full min-h-[44px] rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" type="time" value={value.cutoff_time ?? ""}
        onChange={(event) => onChange({ ...value, cutoff_time: event.target.value || null })} />
    </label>
    <label className="text-xs font-black text-slate-600">최소 주문금액 (원)
      <MoneyInput ariaLabel="최소 주문금액 (원)" className="mt-1 w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" onCommit={(next) => onChange({ ...value, minimum_amount: next })} value={value.minimum_amount ?? null} />
    </label>
    <label className="text-xs font-black text-slate-600">최소 주문 미달 시
      <select className="mt-1 w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" value={value.minimum_policy ?? ""}
        onChange={(event) => onChange({ ...value, minimum_policy: event.target.value as Rule["minimum_policy"] })}>
        {inherit && <option value="">상위 설정 사용</option>}
        <option value="block">주문 막기</option><option value="fee">배송비 받고 주문</option>
        <option value="notice">안내만</option>
      </select>
    </label>
    <label className="text-xs font-black text-slate-600">배송비 (원)
      <MoneyInput ariaLabel="배송비 (원)" className="mt-1 w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" onCommit={(next) => onChange({ ...value, delivery_fee: next })} value={value.delivery_fee ?? null} />
    </label>
  </div>;
}

function DeliveryPreview({ value, parent = {}, company, data, territoryId }: {
  value: Rule; parent?: Rule; company: Rule; data: SettingsResponse | null; territoryId?: string;
}) {
  let text = "설정을 불러오면 배송 안내를 확인할 수 있습니다.";
  if (data?.previewAt) {
    try {
      const before = value.cutoff_days_before ?? parent.cutoff_days_before ?? company.cutoff_days_before ?? 1;
      if (before !== 0 && before !== 1 && before !== 2) throw new Error("마감일을 확인해 주세요.");
      const weekdays = value.delivery_weekdays ?? parent.delivery_weekdays ?? data.companyWeekdays ?? [];
      const holidays = data.holidays.filter(item => item.territory_id === null || item.territory_id === territoryId)
        .map((item): HolidayRule => item.kind === "weekly" ? { kind: "weekly", weekday: item.weekday! }
          : item.kind === "fixed" ? { kind: "fixed", month: item.month!, day: item.day! } : { kind: "date", date: item.holiday_date! });
      text = weekdays.length ? deliveryGuide({ weekdays, cutoffDaysBefore: before,
        cutoffTime: (value.cutoff_time ?? parent.cutoff_time ?? company.cutoff_time ?? "22:00").slice(0, 5),
        holidays, minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, new Date(data.previewAt)).text
        : "배송일은 권역·매장별로 확인해 주세요.";
    } catch { text = "마감 시각과 배송 설정을 확인해 주세요."; }
  }
  return <p className="text-xs text-slate-600" data-testid="delivery-policy-preview">매장에는 이렇게 보입니다: <strong>{text}</strong><br />조회 시점의 설정 예시입니다. 실제 주문은 배송지·품목 조건도 확인합니다.</p>;
}

export function StoreOrderSettingsWorkspace({ companyId }: { companyId: string }) {
  return <CompanyOrderSettings key={companyId} companyId={companyId} />;
}

function CompanyOrderSettings({ companyId }: { companyId: string }) {
  const [showPriceDirection, setShowPriceDirection] = useState(false);
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [company, setCompany] = useState<Rule & { notice: string; marketPriceNotice: string }>({
    ...defaultRule, delivery_weekdays: undefined, notice: "", marketPriceNotice: "싯가·경매가에 따라 달라질 수 있습니다." });
  const [territoryId, setTerritoryId] = useState("");
  const [territoryRule, setTerritoryRule] = useState<Rule>(defaultRule);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [customerPreviewReady, setCustomerPreviewReady] = useState("");
  const [customerRule, setCustomerRule] = useState<Rule>({ delivery_weekdays: null,
    cutoff_days_before: null, cutoff_time: null, minimum_amount: null,
    minimum_policy: null, delivery_fee: null, payment_due_rule: null });
  const [holiday, setHoliday] = useState({ kind: "date", date: "", weekday: 0,
    month: 1, day: 1, territoryId: "", label: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const url = `/api/pricing-order-settings?companyId=${encodeURIComponent(companyId)}`;
  const load = useCallback(async () => {
    const response = await fetch(url, { cache: "no-store" });
    const result = await response.json() as SettingsResponse & { message?: string };
    if (!response.ok || !Array.isArray(result.territories) || !Array.isArray(result.territoryRules)) throw new Error(result.message || "주문 설정을 불러오지 못했습니다.");
    setData(result);
    setShowPriceDirection(result.settings?.show_storefront_price_direction === true);
    if (result.settings) setCompany({
      ...result.settings, notice: result.settings.notice ?? "",
      marketPriceNotice: result.settings.market_price_notice ?? "",
    });
  }, [url]);
  useEffect(() => { void load().catch((error) => setMessage(String(error))); }, [load]);
  useEffect(() => {
    if (!data || !territoryId) return;
    setTerritoryRule(data.territoryRules.find((item) => item.territory_id === territoryId) ?? defaultRule);
  }, [data, territoryId]);
  useEffect(() => {
    if (!data || !customerId) return;
    setCustomerPreviewReady("");
    const empty: Rule = {
      delivery_weekdays: null, cutoff_days_before: null, cutoff_time: null,
      minimum_amount: null, minimum_policy: null, delivery_fee: null, payment_due_rule: null };
    void fetch(`${url}&customerId=${encodeURIComponent(customerId)}`, { cache: "no-store" })
      .then(async (response) => { if (!response.ok) throw new Error("매장별 예외를 불러오지 못했습니다."); return response.json(); }).then((result: { rule?: Rule | null }) => {
        setCustomerRule(result.rule ?? empty); setCustomerPreviewReady(customerId); })
      .catch(() => setMessage("매장별 예외를 불러오지 못했습니다."));
  }, [data, customerId, url]);
  async function save(body: Record<string, unknown>) {
    setBusy(true); setMessage(""); setSuccess("");
    try {
      const response = await fetch("/api/pricing-order-settings", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId, ...body }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "저장하지 못했습니다.");
      await load().catch(() => { throw new Error("저장 후 설정을 다시 불러오지 못했습니다. 새로고침해 확인해 주세요."); });
      setSuccess("저장되었습니다.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function searchCustomers() {
    setMessage(""); setSuccess("");
    try {
      const response = await fetch(`${url}&customerQuery=${encodeURIComponent(customerQuery)}`, { cache: "no-store" });
      const result = await response.json() as { customers?: Customer[]; message?: string };
      if (!response.ok) throw new Error(result.message || "거래처를 찾지 못했습니다.");
      setCustomers(result.customers ?? []);
    } catch (error) { setMessage(error instanceof Error ? error.message : "거래처를 찾지 못했습니다."); }
  }
  async function removeHoliday(id: string) {
    setBusy(true); setMessage(""); setSuccess("");
    try {
      const response = await fetch(`${url}&holidayId=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("휴일을 삭제하지 못했습니다.");
      await load(); setSuccess("휴일을 삭제했습니다.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "휴일을 삭제하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-4">
    <p className="text-xs font-semibold text-slate-500">MAJU 결제 연동 전까지 실제 주문은 후불로 운영합니다. 신규 매장은 회사 공통값 없이 합의한 7일·15일·월말 조건을 매장별로 지정합니다.</p>
    {message ? <p role="status" className="rounded-md bg-rose-50 px-3 py-2 text-sm font-bold text-rose-800">{message}</p>
      : success && <p role="status" className="rounded-md bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800">{success}</p>}
    <section className="space-y-3 rounded-lg border border-slate-200 p-4"><h2 className="text-sm font-black text-slate-950">회사 기본값</h2>
      <PolicyFields value={company} onChange={(rule) => setCompany({ ...company, ...rule })} weekdaysNote="배송 요일은 아래 ‘권역별 배송’(매장별 예외는 매장 설정)에서 정합니다. 단가표 하단도 같은 배송 규칙을 따릅니다." />
      <DeliveryPreview value={company} company={company} data={data} />
      <label className="block text-xs font-black text-slate-600">매장 공지<textarea className="mt-1 w-full rounded-md border border-slate-200 p-2 text-xs font-semibold leading-5" value={company.notice}
        onChange={(event) => setCompany({ ...company, notice: event.target.value })} /></label>
      <label className="block text-xs font-black text-slate-600">시세 품목 안내<textarea className="mt-1 w-full rounded-md border border-slate-200 p-2 text-xs font-semibold leading-5" value={company.marketPriceNotice}
        onChange={(event) => setCompany({ ...company, marketPriceNotice: event.target.value })} /></label>
      <button type="button" disabled={busy} className="maju-button-primary h-9 px-4 text-xs" onClick={() => void save({
        action: "company", ...{
          cutoffDaysBefore: company.cutoff_days_before, cutoffTime: company.cutoff_time,
          minimumAmount: company.minimum_amount, minimumPolicy: company.minimum_policy,
          deliveryFee: company.delivery_fee,
        }, notice: company.notice, marketPriceNotice: company.marketPriceNotice,
      })}>기본값 저장</button>
    </section>
    <section className="space-y-3 rounded-lg border border-slate-200 p-4"><h2 className="text-sm font-black text-slate-950">판매가 등락 공개</h2>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={showPriceDirection} disabled={busy || !data?.priceDirectionAvailable} onChange={event => setShowPriceDirection(event.target.checked)} />주문 링크에 판매가 상승·하락·보합 표시</label>
      <p className="text-xs text-slate-600">기본은 비공개입니다. 같은 문서의 직전 게시 판매가와 비교하며 원가·매입처·마진율은 공개하지 않습니다. 협의단가·싯가 또는 단위·규격·과세 조건이 다른 품목은 표시하지 않습니다.</p>
      <p className="text-xs text-slate-600">마진·품목 규칙 변경은 재계산 후 새 버전을 확정해야 게시가에 반영됩니다. 기존 문서와 링크의 가격은 유지됩니다.</p>
      {!data?.priceDirectionAvailable && <p className="text-xs text-slate-600">현재 사용할 수 없습니다.</p>}
      <Button type="button" className="min-h-11 text-xs" disabled={busy || !data?.priceDirectionAvailable} onClick={() => void save({ action: "storefront-price-direction", enabled: showPriceDirection })}>판매가 등락 공개 설정 저장</Button>
    </section>
    <section className="space-y-3 rounded-lg border border-slate-200 p-4"><h2 className="text-sm font-black text-slate-950">권역별 배송</h2>
      <select aria-label="배송 권역" className="w-full min-h-[44px] rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" value={territoryId}
        onChange={(event) => setTerritoryId(event.target.value)}><option value="">권역 선택</option>
        {data?.territories.filter((item) => item.is_active).map((item) =>
          <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      {territoryId && <><PolicyFields value={territoryRule} onChange={setTerritoryRule} />
        <DeliveryPreview value={territoryRule} company={company} data={data} territoryId={territoryId} />
        <button type="button" disabled={busy} className="maju-button-primary h-9 px-4 text-xs"
          onClick={() => void save({ action: "territory", territoryId,
            weekdays: territoryRule.delivery_weekdays, cutoffDaysBefore: territoryRule.cutoff_days_before,
            cutoffTime: territoryRule.cutoff_time, minimumAmount: territoryRule.minimum_amount,
            minimumPolicy: territoryRule.minimum_policy, deliveryFee: territoryRule.delivery_fee })}>권역 저장</button></>}
    </section>
    <section className="space-y-3 rounded-lg border border-slate-200 p-4"><h2 className="text-sm font-black text-slate-950">매장별 예외</h2>
      <div className="flex gap-2"><SearchInput aria-label="거래처 이름 검색" className="min-w-0 flex-1" onChange={setCustomerQuery} placeholder="거래처 이름 검색" size="sm" value={customerQuery} />
        <button type="button" className="maju-button-secondary h-9 px-4 text-xs" onClick={() => void searchCustomers()}>검색</button></div>
      <select aria-label="거래처 선택" className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" value={customerId}
        onChange={(event) => setCustomerId(event.target.value)}><option value="">거래처 선택</option>
        {customers.map((item) => <option key={item.id} value={item.id}>{item.customer_name}</option>)}</select>
      {customerId && <><PolicyFields value={customerRule} onChange={setCustomerRule} inherit />
        <label className="block text-xs font-black text-slate-600">후불 결제일
          <select className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold"
            value={customerRule.payment_due_rule ?? ""} onChange={(event) => setCustomerRule({ ...customerRule,
              payment_due_rule: (event.target.value || null) as PaymentDueRule | null })}>
            <option value="">후불 결제일 합의 필요</option>{PAYMENT_DUE_RULE_OPTIONS.map((option) => <option key={option}>{option}</option>)}
          </select>
        </label>
        <DeliveryPreview value={customerRule} parent={data?.territoryRules.find(rule => rule.territory_id === customers.find(item => item.id === customerId)?.delivery_territory_id)} company={company} data={customerPreviewReady === customerId ? data : null} territoryId={customers.find(item => item.id === customerId)?.delivery_territory_id ?? undefined} />
        <button type="button" disabled={busy} className="maju-button-primary h-9 px-4 text-xs"
          onClick={() => void save({ action: "customer", customerId,
            weekdays: customerRule.delivery_weekdays, cutoffDaysBefore: customerRule.cutoff_days_before,
            cutoffTime: customerRule.cutoff_time, minimumAmount: customerRule.minimum_amount,
            minimumPolicy: customerRule.minimum_policy, deliveryFee: customerRule.delivery_fee,
            paymentDueRule: customerRule.payment_due_rule })}>매장 예외 저장</button></>}
    </section>
    <section className="space-y-3 rounded-lg border border-slate-200 p-4"><h2 className="text-sm font-black text-slate-950">휴일</h2>
      <div className="grid gap-2 md:grid-cols-3">
        <select aria-label="휴일 종류" className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" value={holiday.kind}
          onChange={(event) => setHoliday({ ...holiday, kind: event.target.value })}>
          <option value="date">지정 날짜</option><option value="weekly">매주</option><option value="fixed">매년 고정</option></select>
        <select aria-label="휴일 권역" className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" value={holiday.territoryId}
          onChange={(event) => setHoliday({ ...holiday, territoryId: event.target.value })}>
          <option value="">모든 권역</option>{data?.territories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        {holiday.kind === "date" ? <input aria-label="휴일 날짜" type="date" className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" value={holiday.date}
          onChange={(event) => setHoliday({ ...holiday, date: event.target.value })} /> : holiday.kind === "weekly" ?
          <select aria-label="휴일 요일" className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" value={holiday.weekday}
            onChange={(event) => setHoliday({ ...holiday, weekday: Number(event.target.value) })}>
            {DAYS.map((day, index) => <option key={day} value={index}>{day}요일</option>)}</select> :
          <div className="flex gap-2"><input aria-label="휴일 월" type="number" min="1" max="12" className="w-1/2 h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold"
            value={holiday.month} onChange={(event) => setHoliday({ ...holiday, month: Number(event.target.value) })} />
            <input aria-label="휴일 일" type="number" min="1" max="31" className="w-1/2 h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold"
              value={holiday.day} onChange={(event) => setHoliday({ ...holiday, day: Number(event.target.value) })} /></div>}
      </div>
      <input aria-label="휴일 이름" className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold" value={holiday.label} placeholder="휴일 이름"
        onChange={(event) => setHoliday({ ...holiday, label: event.target.value })} />
      <button type="button" disabled={busy} className="maju-button-primary h-9 px-4 text-xs"
        onClick={() => void save({ action: "holiday", ...holiday })}>휴일 추가</button>
      <ul className="divide-y">{data?.holidays.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
        <span>{item.label || "휴일"} · {item.kind === "date" ? item.holiday_date : item.kind === "weekly"
          ? `매주 ${DAYS[item.weekday ?? 0]}요일` : `매년 ${item.month}/${item.day}`}</span>
        <IconActionButton action="delete" disabled={busy} label="휴무일 삭제" onClick={() => void removeHoliday(item.id)} />
      </li>)}</ul>
    </section>
  </div>;
}
