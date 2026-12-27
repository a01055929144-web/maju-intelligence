"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ORDER_FOOTER_KEYS, type PublicOrderFooter } from "@/domains/pricing/document-order-footer";
import type { PublicDocumentOutput } from "@/domains/pricing/document-share";
import { koreaDay } from "@/domains/pricing/document";
import { PublicMemberCatalog, PublicSavedCart, PublicShoppingRows } from "./public-document-shopping";
import { formatWon } from "@/domains/shared/money";
import { formatKoreanPhoneNumber } from "@/domains/lead/contact-channels";
import { PublicStoreInquiry } from "./public-store-inquiry";
import { PublicDocumentPaperImages } from "./public-document-paper-images";
import { PricingDocPaper } from "./pricing-doc-paper";
import { SharedPricingAcceptance } from "./shared-pricing-acceptance";
import { Button } from "./ui/button";
import { SearchInput } from "./ui/search-input";
import { BottomActionBar, MobileListRow, MoneyText } from "./ui/mobile";
import { EmptyState } from "./ui/state";
import { Chip } from "./ui/chip";
import { StatusBadge } from "./ui/status-badge";
import { PriceDirectionMark } from "./price-direction-mark";

type OrderEntry = { available: boolean; companyName: string; title: string; version: number; message?: string; member?: boolean; shopping?: boolean; cartScope?: string; itemKeys?: Array<string | null> };
type Inquiry = { status: "available"; phone: string; label: string } | { status: "not_configured" | "unavailable" };

export function PublicPricingDocument({ embedded }: { embedded?: { token: string; orderHref: string } }) {
  const [document, setDocument] = useState<PublicDocumentOutput | null>(null);
  const [message, setMessage] = useState("문서를 확인하고 있습니다.");
  const [expiresAt, setExpiresAt] = useState("");
  const [orderFooter, setOrderFooter] = useState<PublicOrderFooter | null>(null);
  const [inquiry, setInquiry] = useState<Inquiry | null>(null);
  const [inquiryCode, setInquiryCode] = useState("");
  const [orderGuidanceAvailable, setOrderGuidanceAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [acceptance, setAcceptance] = useState<{ token: string; available: boolean } | null>(null);
  const [orderEntry, setOrderEntry] = useState<OrderEntry | null>(null);
  const [orderMessage, setOrderMessage] = useState("");
  const [orderBusy, setOrderBusy] = useState(false);
  const [signupReturned, setSignupReturned] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"table" | "image" | "catalog" | "cart">("table");
  const sequence = useRef(0);
  const continuedOrder = useRef(false);
  const embeddedToken = embedded?.token;
  const member = Boolean(embedded || orderEntry?.member);
  const shopping = !embedded && orderEntry?.shopping === true;
  const draftStorageKey = orderEntry?.cartScope ? `maju:public-cart:${orderEntry.cartScope}` : "";
  const startOrder = useCallback(async (resume = false) => {
    if ((!shopping && member) || !acceptance || !orderEntry?.available || orderBusy) return;
    const current = sequence.current, token = acceptance.token;
    setOrderBusy(true); setOrderMessage("");
    try {
      const sourceScope = orderEntry?.cartScope;
      const sourceStorageKey = sourceScope && /^[A-Za-z0-9_-]{1,100}$/.test(sourceScope) ? `maju:public-order-source:${sourceScope}` : null;
      const sourcePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      const sourceParams = new URLSearchParams(window.location.search);
      let sourceCode = sourceParams.get("sourceCode");
      if (!sourceCode && sourceStorageKey) try {
        if (resume || sourceParams.get("continueOrder") === "1" || sourceParams.get("view") === "cart") {
          const saved = JSON.parse(sessionStorage.getItem(sourceStorageKey) || "null") as { sourceCode?: unknown; expiresAt?: unknown } | null;
          if (saved && typeof saved.sourceCode === "string" && typeof saved.expiresAt === "number" && saved.expiresAt > Date.now()) sourceCode = saved.sourceCode;
          else if (sourceStorageKey) sessionStorage.removeItem(sourceStorageKey);
        } else sessionStorage.removeItem(sourceStorageKey);
      } catch { /* Optional attribution never blocks ordering. */ }
      if (!sourceCode || !sourcePattern.test(sourceCode)) sourceCode = null;
      const cart = shopping ? Object.entries(quantities).map(([key, quantity]) => ({ key, quantity })) : [];
      const response = await fetch("/api/pricing-documents/order-intent", { method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...(cart.length ? { cart } : {}), ...(sourceCode ? { sourceCode } : {}) }) });
      const result = await response.json() as { cart?: unknown[]; intent?: string; sourceCode?: unknown; message?: string; next?: string; storeUrl?: string };
      if (!response.ok) throw new Error(result.message || "가입 연결을 확인하지 못했습니다. 다시 시도해 주세요.");
      const verifiedSource = typeof result.sourceCode === "string" && sourcePattern.test(result.sourceCode) ? result.sourceCode.toLowerCase() : null;
      try {
        if (sourceStorageKey && verifiedSource) sessionStorage.setItem(sourceStorageKey, JSON.stringify({ sourceCode: verifiedSource, expiresAt: Date.now() + 300_000 }));
        else if (sourceStorageKey) sessionStorage.removeItem(sourceStorageKey);
      } catch { /* Attribution storage is optional; order/cart behavior is unchanged. */ }
      if (result.next === "order") {
        if (typeof result.storeUrl !== "string" || !/^\/store\?products=all#[0-9a-f-]{36}\.[0-9a-f]{32}\.[0-9a-f]{64}$/.test(result.storeUrl))
          throw new Error("주문 연결을 확인하지 못했습니다. 다시 시도해 주세요.");
        if (sequence.current === current && window.location.hash.slice(1) === token) {
          if (cart.length) {
            if (!Array.isArray(result.cart) || result.cart.length !== cart.length) throw new Error("담은 품목을 옮기지 못했습니다. 다시 시도해 주세요.");
            try { localStorage.removeItem(draftStorageKey); } catch { /* The server cart is already saved. */ }
            setQuantities({});
            setView("cart");
            window.history.replaceState(null, "", `/pricing-document?view=cart${verifiedSource ? `&sourceCode=${encodeURIComponent(verifiedSource)}` : ""}#${token}`);
          } else {
            const destination = new URL(result.storeUrl, window.location.origin);
            if (verifiedSource) destination.searchParams.set("sourceCode", verifiedSource);
            try { if (sourceStorageKey) sessionStorage.removeItem(sourceStorageKey); } catch { /* Optional attribution only. */ }
            window.location.assign(destination.pathname + destination.search + destination.hash);
          }
        }
        return;
      }
      if (resume) throw new Error("매장 연결이 확인되면 다시 주문을 시작해 주세요. 담은 품목은 이 브라우저에 남아 있습니다.");
      if (typeof result.intent !== "string" || result.intent.length > 1500 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(result.intent))
        throw new Error("가입 연결을 확인하지 못했습니다. 다시 시도해 주세요.");
      if (sequence.current === current && window.location.hash.slice(1) === token)
        window.location.assign(`/store/activate#${result.intent}`);
    } catch (error) {
      if (sequence.current === current) setOrderMessage(error instanceof Error ? error.message : "가입 연결을 확인하지 못했습니다. 다시 시도해 주세요.");
    } finally { setOrderBusy(false); }
  }, [acceptance, draftStorageKey, member, orderEntry, orderBusy, quantities, shopping]);
  const load = useCallback(async () => {
    const current = ++sequence.current;
    setDocument(null); setOrderFooter(null); setInquiry(null); setOrderGuidanceAvailable(false); setAcceptance(null); setOrderEntry(null); setOrderMessage(""); setQuantities({}); setQuery(""); setView("table"); setBusy(true); setMessage("문서를 확인하고 있습니다.");
    try {
      const token = embeddedToken ?? window.location.hash.slice(1);
      if (!token || token.length > 200) throw new Error("공유 링크를 확인해 주세요. 담당자에게 새 링크를 요청해 주세요.");
      const response = await fetch("/api/pricing-documents/public", { method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const result = await response.json() as { document?: PublicDocumentOutput; expiresAt?: string; message?: string; acceptanceAvailable?: boolean; orderEntry?: OrderEntry; inquiry?: Inquiry; storeInquiry?: { companyCode?: unknown }; orderFooter?: PublicOrderFooter; orderGuidanceAvailable?: boolean };
      if (!response.ok || !result.document) throw new Error(result.message || "문서를 확인하지 못했습니다. 다시 시도해 주세요.");
      if (!result.expiresAt || !Number.isFinite(Date.parse(result.expiresAt))) throw new Error("링크 유효기간을 확인하지 못했습니다. 다시 시도해 주세요.");
      if (sequence.current === current && result.orderEntry?.shopping && result.orderEntry.cartScope) {
        try {
          const saved = JSON.parse(localStorage.getItem(`maju:public-cart:${result.orderEntry.cartScope}`) || "{}") as Record<string, unknown>;
          const allowed = new Set(result.orderEntry.itemKeys ?? []);
          setQuantities(Object.fromEntries(Object.entries(saved).filter(([key, value]) => allowed.has(key) &&
            typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 9999).slice(0, 100)) as Record<string, number>);
        } catch { /* Browser storage may be unavailable. */ }
      }
      if (sequence.current === current && result.orderEntry?.shopping && result.orderEntry.member &&
        new URLSearchParams(window.location.search).get("view") === "cart") setView("cart");
      if (sequence.current === current) {
        setOrderGuidanceAvailable(result.orderGuidanceAvailable === true);
        setOrderFooter(result.orderFooter ?? null);
        setInquiryCode(typeof result.storeInquiry?.companyCode === "string" && /^co-[0-9a-f]{32}$/.test(result.storeInquiry.companyCode) ? result.storeInquiry.companyCode : "");
        const contact = result.inquiry;
        setInquiry(contact?.status === "available" && typeof contact.phone === "string" &&
          (/^0\d{8,10}$/.test(contact.phone) || /^1[568]\d{6}$/.test(contact.phone)) && typeof contact.label === "string"
          ? { status: "available", phone: contact.phone, label: contact.label.slice(0, 30) }
          : contact ? { status: contact.status === "not_configured" ? "not_configured" : "unavailable" } : null);
        setDocument(result.document); setExpiresAt(result.expiresAt); setAcceptance({ token, available: result.acceptanceAvailable === true }); setOrderEntry(result.orderEntry ?? null); setMessage("");
      }
    } catch (error) { if (sequence.current === current) setMessage(error instanceof Error ? error.message : "문서를 확인하지 못했습니다."); }
    finally { if (sequence.current === current) setBusy(false); }
  }, [embeddedToken]);
  useEffect(() => {
    void load();
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void load(); };
    window.addEventListener("hashchange", load); window.addEventListener("pageshow", restore);
    return () => { ++sequence.current; window.removeEventListener("hashchange", load); window.removeEventListener("pageshow", restore); };
  }, [load]);
  useEffect(() => {
    if ((!shopping && member) || !acceptance || !orderEntry?.available || continuedOrder.current || new URLSearchParams(window.location.search).get("continueOrder") !== "1") return;
    continuedOrder.current = true;
    setSignupReturned(true);
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
    void startOrder(shopping);
  }, [acceptance, member, orderEntry, shopping, startOrder]);
  useEffect(() => {
    if (!document) return;
    const hardCutoff = Date.parse(expiresAt), priceCutoff = document.expired ? Infinity : Date.parse(`${document.validUntil}T15:00:00Z`);
    let timer: number | undefined;
    const check = () => {
      window.clearTimeout(timer);
      if (Date.now() >= hardCutoff) {
        ++sequence.current; setDocument(null); setInquiry(null); setAcceptance(null); setOrderEntry(null);
        setMessage("링크 열람기간이 끝났습니다. 발행 회사에 새 링크를 요청해 주세요.");
      } else if (Date.now() >= priceCutoff) {
        ++sequence.current;
        setDocument(previous => previous ? { ...previous, expired: true, lines: previous.lines.map(line => ({ ...line, price: null })) } : null);
        setAcceptance(previous => previous ? { ...previous, available: false } : null);
        setOrderEntry(previous => previous ? { ...previous, available: false } : null); setOrderMessage("");
        setMessage("가격·주문 유효기간이 지났습니다. 새 단가표는 발행 회사에 요청해 주세요.");
      } else timer = window.setTimeout(check, Math.min(2147483647, Math.min(hardCutoff, priceCutoff) - Date.now()));
    };
    const visible = () => { if (window.document.visibilityState === "visible") check(); };
    window.addEventListener("focus", check); window.document.addEventListener("visibilitychange", visible);
    check();
    return () => {
      window.clearTimeout(timer); window.removeEventListener("focus", check);
      window.document.removeEventListener("visibilitychange", visible);
    };
  }, [document, expiresAt]);
  const safeDocument = document && koreaDay() > document.validUntil ? { ...document, expired: true, lines: document.lines.map(l => ({ ...l, price: null })) } : document;
  const expiredGuidance = Boolean(safeDocument?.expired && orderGuidanceAvailable);
  const Container = embedded ? "section" : "main";
  const orderHref = embedded?.orderHref ?? "/store?view=order";
  const showOrder = Boolean(safeDocument && (orderEntry || member)) && (view !== "cart" || (shopping && member));
  const orderDisabled = Boolean(safeDocument?.expired || (!member && !orderEntry?.available));
  const firstPricedLine = safeDocument?.lines.find(line => line.price !== null);
  const orderLabel = safeDocument?.expired ? "주문 기간 종료"
    : shopping && orderEntry?.available ? (member ? "주문 화면 열기" : "카카오로 시작")
    : member ? "이 단가표로 주문하기" : orderEntry?.available ? (firstPricedLine ? "이 단가로 주문 시작" : "주문 시작") : "주문 연결 준비 중";
  const tableVisible = !shopping || view === "table";
  const keyword = query.trim().toLocaleLowerCase("ko-KR");
  const lines = safeDocument?.lines.filter(line => !keyword ||
    [line.displayName, line.brand, line.spec, line.unit].some(value => value.toLocaleLowerCase("ko-KR").includes(keyword))) ?? [];
  const shoppingRows = safeDocument?.lines.map((line, rowKey) => ({
    ...line, rowKey, itemKey: safeDocument.expired ? null : orderEntry?.itemKeys?.[rowKey] ?? null,
  })) ?? [];
  const picked = new Map(shoppingRows.flatMap(row => row.itemKey && quantities[row.itemKey] ? [[row.itemKey, row] as const] : []));
  const pickedQuantity = Array.from(picked.keys()).reduce((sum, key) => sum + quantities[key], 0);
  const pickedTotal = Array.from(picked).reduce((sum, [key, row]) => sum + Math.round((row.price ?? 0) * quantities[key]), 0);
  function changeQuantity(key: string, quantity: number) {
    const next = { ...quantities };
    if (quantity) next[key] = quantity;
    else delete next[key];
    if (Object.keys(next).length > 100) { setOrderMessage("한 번에 100개 품목까지 담을 수 있습니다."); return; }
    try { localStorage.setItem(draftStorageKey, JSON.stringify(next)); }
    catch { setOrderMessage("브라우저 저장 공간이 비활성화되어 품목을 담을 수 없습니다."); return; }
    setQuantities(next);
    setOrderMessage("");
  }
  const filtered = Boolean(safeDocument && lines.length !== safeDocument.lines.length);
  const desktopTable = safeDocument && shopping && safeDocument.layout !== "table"
    ? { ...safeDocument, layout: "table" as const } : safeDocument;
  const separateScreenTable = desktopTable !== safeDocument || filtered;
  const until = safeDocument ? untilLabel(safeDocument.validUntil) : "";
  return <Container className={`mx-auto max-w-[900px] space-y-4 p-4 ${showOrder && !embedded ? (shopping ? "pb-32 print:pb-4" : "max-md:pb-28") : ""}`}>
    {embedded && <h1 className="text-lg font-semibold">공유 문서</h1>}
    {signupReturned && <section aria-label="가입 완료 안내" className="space-y-1 rounded border bg-emerald-50 p-4 print:hidden">
      <h2 className="font-bold">내 매장 가입을 마쳤습니다</h2>
      <p>고객사가 확인하면 전체 상품 가격과 단가 추이가 열립니다. 보통 하루 안에 확인됩니다.</p>
    </section>}
    {message && <p role="status">{message}</p>}
    {!safeDocument && !busy && message && <Button variant="outline" className="min-h-[44px]" onClick={() => void load()}>다시 확인</Button>}
    {safeDocument?.expired && (shopping || orderGuidanceAvailable) && <section aria-label="기간 지난 단가표" className="space-y-2 rounded border bg-white p-4 print:hidden">
      <h2 className="font-bold">새 단가표를 받으세요</h2>
      <p>기간이 지나 이 단가표로는 주문할 수 없습니다. 발행 회사 담당자에게 새 단가표를 요청해 주세요.</p>
      {member && <Link className="maju-button-primary inline-flex min-h-[44px] items-center" href="/store?view=home">받은 단가표로 돌아가기</Link>}
    </section>}
    {safeDocument && shopping && <nav aria-label="공개 문서 보기" className="flex flex-wrap gap-2 print:hidden">
      {([["table", `단가표 품목 ${safeDocument.lines.length}`], ["catalog", member ? "전체 상품" : "전체 상품 · 가입 후"], ["image", "문서 이미지"]] as const).map(([id, label]) =>
        <Button key={id} type="button" variant={view === id ? "default" : "outline"} aria-pressed={view === id}
          className="min-h-[44px]" onClick={() => {
            if (view === "cart") window.history.replaceState(null, "", window.location.pathname + window.location.hash);
            setView(id);
          }}>{label}</Button>)}
    </nav>}
    {safeDocument && shopping && member && view === "cart" && acceptance &&
      <PublicSavedCart token={acceptance.token} rows={shoppingRows} />}
    {safeDocument && shopping && view === "image" && <div className={`print:hidden ${expiredGuidance ? "opacity-50" : ""}`}><PublicDocumentPaperImages document={safeDocument} /></div>}
    {safeDocument && shopping && view === "catalog" && <section aria-label="전체 상품" className="space-y-4 rounded border bg-white p-4 print:hidden">
      <h2 className="text-base font-bold">전체 상품</h2>
      <p>{member ? "주문 화면에서 연결된 유통사의 상품과 내 단가를 확인할 수 있습니다." : "가입하면 단가 추이 · 전체 상품 · 주문을 이용할 수 있습니다."}</p>
      {member && acceptance && <PublicMemberCatalog token={acceptance.token} />}
      {!member && <div className="grid gap-3 blur-sm" aria-hidden="true">
        {[0, 1, 2].map(row => <div key={row} className="flex justify-between gap-4 border-b pb-3">
          <span className="h-4 w-32 rounded bg-slate-300" /><span className="h-4 w-16 rounded bg-slate-300" />
        </div>)}
      </div>}
    </section>}
    {safeDocument && (embedded ? <PricingDocPaper output={safeDocument} /> : <div className={`${tableVisible ? "space-y-4" : "hidden print:block"} ${expiredGuidance ? "opacity-50 print:opacity-100" : ""}`}>
      <PublicSheetHeader className={shopping ? "space-y-1 print:hidden" : "space-y-1 md:hidden print:hidden"} document={safeDocument} />
      {!embedded && <PublicKeyInfo until={until} footer={orderFooter} inquiry={inquiry} inquiryCode={inquiryCode} companyName={safeDocument.companyName} />}
      {(shopping || safeDocument.lines.length > 15) && <div className="print:hidden">
        <SearchInput aria-label="문서 품목 검색" className="w-full min-h-11" placeholder="품목명·규격 검색" value={query} onChange={setQuery} />
      </div>}
      <div className={shopping || separateScreenTable ? "hidden print:block" : "hidden md:block print:block"}>
        <PricingDocPaper output={safeDocument} />
      </div>
      {shopping && <PublicShoppingRows rows={shoppingRows.filter((_, index) => lines.includes(safeDocument.lines[index]))}
        quantities={quantities} change={changeQuantity} />}
      {!shopping && separateScreenTable && desktopTable && <div className="hidden md:block print:hidden">
        {lines.length ? <PricingDocPaper output={{ ...desktopTable, lines }} /> : <EmptyState bare message="검색에 맞는 품목이 없습니다." />}
      </div>}
      {!shopping && <div className="md:hidden print:hidden">
        <PublicLineGroups lines={lines} keyword={keyword} showTaxType={safeDocument.display.showTaxType} validUntil={safeDocument.validUntil} />
      </div>}
    </div>)}
    {safeDocument && orderFooter && !embedded && <section aria-label="현재 주문·배송 기준" className="space-y-2 rounded border bg-white p-4 text-sm print:hidden">
      <h2 className="font-semibold">현재 주문·배송 기준</h2>
      {orderFooter.status === "available" ? orderFooter.items.filter(item => (ORDER_FOOTER_KEYS as readonly string[]).includes(item.key)).map(item => <p key={item.key}>{item.label} · {item.value}</p>) : <>
        <p role="status">주문·배송 설정을 확인하지 못했습니다. 발행 회사에 확인해 주세요.</p>
        <Button variant="outline" className="min-h-[44px]" onClick={() => void load()}>주문·배송 설정 다시 확인</Button>
      </>}
    </section>}
    {safeDocument && inquiry && !embedded && <section aria-label="발행 회사 문의" className="space-y-2 print:hidden">
      {inquiry.status === "available" ? <>
        <p className="break-words">{[safeDocument.companyName, inquiry.label && inquiry.label !== safeDocument.companyName ? inquiry.label : ""].filter(Boolean).join(" · ")}<span className={expiredGuidance ? "block text-[24px] font-semibold" : ""}>{expiredGuidance ? "" : " · "}{formatKoreanPhoneNumber(inquiry.phone)}</span></p>
        <a className={`maju-button-secondary inline-flex items-center justify-center ${expiredGuidance ? "!min-h-[48px] w-full" : "min-h-[44px]"}`} href={`tel:${inquiry.phone}`}>{expiredGuidance ? "담당자에게 전화" : "발행 회사에 전화 문의"}</a>
      </> : inquiry.status === "not_configured" ? <p>이 문서에 공개 문의 연락처가 등록되지 않았습니다. 전달받은 안내문의 연락처를 확인해 주세요.</p> : <>
        <p role="status">문의 연락처를 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.</p>
        <Button variant="outline" className="min-h-[44px]" onClick={() => void load()}>문의 연락처 다시 확인</Button>
      </>}
    </section>}
    {showOrder && <section aria-label="공개 문서 주문 안내" className="space-y-2 text-[15px] text-slate-700 print:hidden">
      <p>가격·주문 {until}</p>
      {shopping && !orderDisabled && orderEntry?.available && !member ? <p>카카오로 시작하면 거래 약관과 개인정보 처리에 동의합니다.</p> : member ? <p>주문 메뉴에서 발급된 주문 가능 문서를 확인해 주세요.</p>
        : safeDocument?.expired ? <p>새 단가표는 발행 회사에 요청해 주세요.</p>
        : !orderEntry?.available ? <p>{orderEntry?.message || "주문 연결을 준비 중입니다. 발행 회사에 문의해 주세요."}</p>
        : <p>카카오로 로그인한 뒤 주문을 시작할 수 있습니다.</p>}
      {orderMessage && <p role="status">{orderMessage}</p>}
      {member && !shopping ? !orderDisabled && <Link className={`maju-button-primary inline-flex min-h-[48px] items-center justify-center ${embedded ? "" : "max-md:fixed max-md:inset-x-4 max-md:bottom-[calc(0.75rem+env(safe-area-inset-bottom))] max-md:z-30"}`} href={orderHref}>{orderLabel}</Link> : <>
        {!shopping && <Button className="hidden min-h-[48px] md:inline-flex" disabled={orderDisabled || !orderEntry?.available || orderBusy} type="button" onClick={() => void startOrder()}>{orderBusy ? "확인 중…" : orderLabel}</Button>}
        <div className={shopping ? "fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[900px] bg-white" : "fixed inset-x-0 bottom-0 z-30 md:hidden"}>
          {shopping && picked.size > 0 && !orderDisabled && <p className="px-4 pt-2 text-sm" role="status">
            담은 품목 {picked.size} · 수량 {pickedQuantity} · 표시 단가 합계 {formatWon(pickedTotal)} · 아직 주문 전
          </p>}
          {!shopping && !member && !orderDisabled && orderEntry?.available && <p className="bg-white px-4 pt-2 text-sm font-semibold text-slate-700 md:hidden">카카오로 가입·로그인 후 주문{until ? ` · ${until}` : ""}</p>}
          <BottomActionBar busy={orderBusy} disabled={orderDisabled || !orderEntry?.available} onClick={() => void startOrder()}>{orderLabel}</BottomActionBar>
        </div>
      </>}
    </section>}
    {safeDocument && !safeDocument.expired && acceptance?.available && !embedded && <SharedPricingAcceptance key={`${acceptance.token}:${expiresAt}`} token={acceptance.token} kind={safeDocument.kind} />}
    {safeDocument && <p className="text-xs text-slate-500 print:hidden">문서를 여는 것만으로는 수락이나 주문이 접수되지 않습니다.</p>}
  </Container>;
}

type PublicLine = PublicDocumentOutput["lines"][number] & { category?: string };

function untilLabel(validUntil: string) {
  const end = /^(\d{4})-(\d{2})-(\d{2})$/.exec(validUntil);
  return end ? `${Number(end[2])}월 ${Number(end[3])}일까지` : "";
}

function PublicSheetHeader({ document, className }: { document: PublicDocumentOutput; className: string }) {
  const color = document.theme === "blue" ? "text-teal-700" : document.theme === "green" ? "text-emerald-700" : "text-slate-800";
  const logoUrl = (document as PublicDocumentOutput & { logoUrl?: string }).logoUrl;
  return <header className={className}>
    <div className="flex items-center gap-2">
      {logoUrl ? <img alt={`${document.companyName} 로고`} className="h-9 w-auto max-w-[120px] object-contain" onError={(event) => { event.currentTarget.style.display = "none"; }} src={logoUrl} /> : null}
      <p className={`text-[15px] font-bold ${color}`}>{document.companyName}</p>
    </div>
    <h1 className="break-keep text-xl font-bold">{document.title}</h1>
    <p className="text-[15px] text-slate-600">{untilLabel(document.validUntil)} · {document.display.priceIncludesTax ? "부가세 포함" : "부가세 별도"}</p>
    {document.expired && <p className="text-[15px] text-slate-600">유효기간이 지나 가격을 표시하지 않습니다.</p>}
  </header>;
}

/**
 * 견적서·단가표 미리보기의 "휴대폰" 칸. 점주가 링크로 여는 휴대폰 화면과 같은 부품(머리·주문 안내·행사 먼저 목록)을 그대로 쓴다.
 * 주문 버튼은 모양만 보여 주고 누를 수 없다.
 */
export function PublicSheetMobilePreview({ document, footer }: { document: PublicDocumentOutput; footer: PublicOrderFooter | null }) {
  const until = untilLabel(document.validUntil);
  return <div className="space-y-4">
    <PublicSheetHeader className="space-y-1" document={document} />
    <PublicKeyInfo until={until} footer={footer} inquiry={null} companyName={document.companyName} />
    <PublicLineGroups lines={document.lines} keyword="" showTaxType={document.display.showTaxType} validUntil={document.validUntil} />
    <div aria-hidden="true" className="space-y-2 border-t pt-3">
      {!document.expired && <p className="text-sm font-semibold text-slate-700">카카오로 가입·로그인 후 주문{until ? ` · ${until}` : ""}</p>}
      <Button className="min-h-[48px] w-full" disabled tabIndex={-1} type="button">{document.expired ? "주문 기간 종료" : "이 단가로 주문 시작"}</Button>
    </div>
  </div>;
}

/** 휴대폰 공개 단가표: 위쪽 핵심 안내(마감·배송 요일·기한·문의). */
function PublicKeyInfo({ until, footer, inquiry, inquiryCode = "", companyName }: { until: string; footer: PublicOrderFooter | null; inquiry: Inquiry | null; inquiryCode?: string; companyName: string }) {
  const items = footer?.status === "available" ? footer.items.filter(item => (ORDER_FOOTER_KEYS as readonly string[]).includes(item.key)) : [];
  const rows: Array<[string, string]> = [...items.map(item => [item.label, item.value] as [string, string]), ...(until ? [["가격 기한", until] as [string, string]] : [])];
  if (!rows.length && inquiry?.status !== "available" && !inquiryCode) return null;
  return <section aria-label="주문 안내" className="rounded-lg border border-slate-200 bg-white p-4 print:hidden">
    <h2 className="text-sm font-bold text-slate-950">주문 안내</h2>
    {rows.length > 0 && <dl className="mt-2 grid gap-1.5 text-[15px]">
      {rows.map(([label, value]) => <div key={label} className="flex min-w-0 gap-3"><dt className="w-20 shrink-0 font-semibold text-slate-500">{label}</dt><dd className="min-w-0 break-keep font-semibold text-slate-900">{value}</dd></div>)}
    </dl>}
    {inquiry?.status === "available" && <a className="mt-3 flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-[15px] font-semibold text-slate-800" href={`tel:${inquiry.phone}`}>
      {(inquiry.label && inquiry.label !== companyName ? inquiry.label : companyName) || "발행 회사"} 전화 문의 · {formatKoreanPhoneNumber(inquiry.phone)}
    </a>}
    {inquiryCode && <PublicStoreInquiry companyCode={inquiryCode} />}
  </section>;
}

/** 휴대폰 공개 단가표 품목: 행사 먼저, 나머지는 분류별로(분류 고르기 칩). 검색 중에는 한 목록. */
function PublicLineGroups({ lines, keyword, showTaxType, validUntil }: { lines: PublicLine[]; keyword: string; showTaxType: boolean; validUntil: string }) {
  const [category, setCategory] = useState("");
  const promos = lines.filter(line => line.badge);
  const regular = lines.filter(line => !line.badge);
  const names = Array.from(new Set(regular.map(line => line.category || "기타")));
  const grouped = names.length > 1 && !keyword;
  const shown = grouped && category ? regular.filter(line => (line.category || "기타") === category) : regular;
  const row = (line: PublicLine, index: number) => <li key={index}>
    <MobileListRow title={<span className="inline-flex min-w-0 items-center gap-1.5">{line.badge && <StatusBadge tone={line.badge === "행사" ? "promo" : "warning"}>{line.badge}</StatusBadge>}<span className="min-w-0 truncate">{line.displayName}</span></span>} subtitle={<>
      <span>{[line.spec, line.unit].filter(Boolean).join(" · ")}</span>
      <span className="block whitespace-normal">{[
        line.brand,
        showTaxType ? (line.taxType === "exempt" ? "면세" : "과세") : "",
        line.badge && line.endsOn && line.endsOn !== validUntil ? `${line.endsOn.slice(5).replace("-", "/")}까지` : "",
        line.badge && line.remaining != null ? `남은 ${line.remaining}` : "",
      ].filter(Boolean).join(" · ")}</span>
    </>} trailing={line.price === null ? <span className="text-sm font-semibold text-slate-500">단가 문의</span> : <><MoneyText value={line.price} /><PriceDirectionMark direction={line.salesPriceDirection} /></>} />
  </li>;
  if (!lines.length) return <EmptyState bare className="rounded-lg border bg-white p-4" message={keyword ? "검색에 맞는 품목이 없습니다." : "표시 가능한 품목이 없습니다."} />;
  return <section aria-label="문서 품목" className="space-y-4">
    <p className="text-sm font-semibold text-slate-600">품목 {lines.length}개{promos.length ? ` · 행사 ${promos.length}개` : ""}</p>
    {promos.length > 0 && <section aria-label="행사 품목" className="overflow-hidden rounded-lg border border-orange-200 bg-white">
      <h2 className="flex items-center gap-2 border-b border-orange-100 bg-orange-50 px-4 py-2.5 text-[15px] font-bold text-slate-950"><StatusBadge tone="promo">행사</StatusBadge>행사 상품 {promos.length}</h2>
      <ul>{promos.map(row)}</ul>
    </section>}
    {grouped && <nav aria-label="분류" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      <Chip selected={!category} onClick={() => setCategory("")}>전체 {regular.length}</Chip>
      {names.map(name => <Chip key={name} selected={category === name} onClick={() => setCategory(name)}>{name} {regular.filter(line => (line.category || "기타") === name).length}</Chip>)}
    </nav>}
    {grouped && !category
      ? names.map(name => <section key={name} aria-label={name} className="overflow-hidden rounded-lg border bg-white">
          <h2 className="border-b bg-slate-50 px-4 py-2.5 text-[15px] font-bold text-slate-950">{name} <span className="font-semibold text-slate-500">{regular.filter(line => (line.category || "기타") === name).length}</span></h2>
          <ul>{regular.filter(line => (line.category || "기타") === name).map(row)}</ul>
        </section>)
      : shown.length > 0 && <section aria-label={category || "전체 품목"} className="overflow-hidden rounded-lg border bg-white"><ul>{shown.map(row)}</ul></section>}
  </section>;
}
