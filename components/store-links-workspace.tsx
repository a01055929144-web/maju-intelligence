"use client";

import { useCallback, useEffect, useState } from "react";
import { matchIssuedLinks } from "@/domains/pricing/match-issued-links";
import { Button } from "./ui/button";
import { CommonDataTable, type CommonTableColumn } from "./common-data-table";
import { formatWon } from "@/domains/shared/money";
import { useConfirm } from "./ui/confirm-dialog";
import { SearchInput } from "./ui/search-input";
import { EmptyState } from "./ui/state";
import NextLink from "next/link";
import { copyText as copyToClipboard } from "@/lib/copy-text";
import { documentOrderQr } from "@/lib/pricing/document-order-qr";
import { documentExpiryNotice } from "@/domains/pricing/document-expiry";

type Draft = { id: string; content: { title: string }; revision: number };
type Version = { id: string; documentId: string; version: number; content: { title: string }; publishedAt: string };
type Customer = { id: string; customer_name: string; address?: string | null };
type Link = { id: string; kind?: "document" | "catalog"; customerId: string; customerName: string; documentTitle: string; documentVersion: number | null;
  documentValidUntil?: string | null;
  url: string; issuedAt: string; expiresAt: string; revokedAt: string | null;
  canOrder: boolean; viewCount: number; lastViewedAt: string | null;
  orderCount: number; interest: string; stage: string };
type Event = { id: string; event_type: string; occurred_at: string;
  device_class: string | null; actor_name: string | null };
type DetailItem = { name: string; spec: string; source: "promotion" | "store" | "grade" | "base" | "edited" | "document" };

export function StoreLinksWorkspace({ companyId, detailEnabled = false, initial }: { companyId: string; initial?: { documentId: string; versionId: string }; detailEnabled?: boolean }) {
  const { confirm, confirmDialog } = useConfirm();
  const [documents, setDocuments] = useState<Draft[]>([]);
  const [kind, setKind] = useState<"document" | "catalog">("document");
  const [catalogEnabled, setCatalogEnabled] = useState(false);
  const [requestedVersion, setRequestedVersion] = useState(initial?.versionId);
  const [documentId, setDocumentId] = useState("");
  const [versions, setVersions] = useState<Version[]>([]);
  const [versionId, setVersionId] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customersSearched, setCustomersSearched] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<string[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [linksLoaded, setLinksLoaded] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [detail, setDetail] = useState<{ link: Link; events: Event[]; items: DetailItem[]; ledgerExposure?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [batch, setBatch] = useState<{ version: string; rows: NonNullable<ReturnType<typeof matchIssuedLinks>> } | null>(null);
  const [createdUrl, setCreatedUrl] = useState("");
  const [documentFilter, setDocumentFilter] = useState("");
  const [expiredOnly, setExpiredOnly] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [qr, setQr] = useState<{ url: string; dataUrl: string } | null>(null);
  const [settingsNotice, setSettingsNotice] = useState("");
  const base = `companyId=${encodeURIComponent(companyId)}`;
  const loadLinks = useCallback(async () => {
    setLinksLoaded(false);
    const response = await fetch(`/api/pricing-store-links?${base}&page=${page}`, { cache: "no-store" });
    const result = await response.json() as { items?: Link[]; hasMore?: boolean; catalogEnabled?: boolean; message?: string };
    if (!response.ok) throw new Error(result.message || "링크를 불러오지 못했습니다.");
    setLinks(result.items ?? []); setHasMore(result.hasMore === true); setCatalogEnabled(result.catalogEnabled === true);
    setLinksLoaded(true);
  }, [base, page]);
  useEffect(() => { void loadLinks().catch((error) => setMessage(String(error))); }, [loadLinks]);
  useEffect(() => {
    let active = true;
    void fetch(`/api/pricing-documents?${base}&action=list`, { cache: "no-store" })
      .then(async response => { if (!response.ok) throw new Error(); return response.json(); })
      .then((result: { result?: { items?: Draft[] } }) => {
          if (!active) return;
          const items = result.result?.items ?? [];
          setDocuments(items);
          if (!initial) return;
          if (items.some(item => item.id === initial.documentId)) setDocumentId(initial.documentId);
          else setMessage("이 단가표를 찾을 수 없습니다. 문서를 다시 선택해 주세요.");
        }).catch(() => { if (active) setMessage("발행 문서를 불러오지 못했습니다."); });
    return () => { active = false; };
  }, [base, initial]);
  useEffect(() => {
    let active = true;
    setVersions([]);
    if (!documentId) return;
    void fetch(`/api/pricing-documents?${base}&action=versions&id=${encodeURIComponent(documentId)}`, { cache: "no-store" })
      .then(async (response) => { if (!response.ok) throw new Error(); return response.json(); }).then((result: { result?: Version[] }) => {
        if (!active) return;
        const items = (result.result ?? []).filter(item => item.documentId === documentId);
        setVersions(items);
        if (requestedVersion) {
          if (items.some(item => item.id === requestedVersion)) setVersionId(requestedVersion);
          else setMessage("해당 발행 버전을 찾을 수 없습니다. 버전을 다시 선택해 주세요.");
        }
      }).catch(() => { if (active) setMessage("문서 버전을 불러오지 못했습니다. 문서를 다시 선택해 주세요."); });
    return () => { active = false; };
  }, [base, documentId, requestedVersion]);
  async function checkSettings() {
    setSettingsNotice("");
    const response = await fetch(`/api/pricing-order-settings?${base}`, { cache: "no-store" });
    const result = await response.json() as { settings?: { cutoff_time: string | null; minimum_amount: number | null } | null; message?: string };
    if (!response.ok) throw new Error(result.message || "주문 설정을 확인하지 못했습니다. 다시 시도해 주세요.");
    const minimum = result.settings?.minimum_amount;
    const minimumText = typeof minimum === "number" && Number.isSafeInteger(minimum) && minimum >= 0 ? formatWon(minimum) : "확인 필요";
    setSettingsNotice(result.settings
      ? `저장된 주문 설정 확인 · 마감 ${result.settings.cutoff_time || "확인 필요"} · 최소 ${minimumText}. 실제 배송일과 금액은 매장별 권역·거래처 설정으로 다시 확인합니다.`
      : "저장된 회사 주문 설정이 없습니다. 기존 기본값을 사용하며, 배송 권역·요일은 주문 설정 화면에서 확인해 주세요.");
  }
  async function searchCustomers() {
    setBatch(null); setBusy(true); setMessage(""); setCustomerId(""); setSelectedCustomerIds([]); setCustomers([]); setCustomersSearched(false);
    try {
      const response = await fetch(`/api/pricing-order-settings?${base}&customerQuery=${encodeURIComponent(customerQuery)}`);
      const result = await response.json() as { customers?: Customer[]; message?: string };
      if (!response.ok) throw new Error(result.message || "거래처를 찾지 못했습니다.");
      setCustomers(Array.from(new Map((result.customers ?? []).map(item => [item.id, item] as const)).values()));
      setCustomersSearched(true);
    } catch (error) { setMessage(error instanceof Error ? error.message : "거래처를 찾지 못했습니다."); }
    finally { setBusy(false); }
  }
  const issueReady = kind === "catalog" || versions.some(version => version.id === versionId);
  const issueBody = kind === "catalog" ? { kind } : { documentVersionId: versionId };
  async function action(payload: Record<string, unknown>) {
    setBatch(null); setCreatedUrl("");
    setBusy(true); setMessage("");
    try {
      if (payload.action === "create" || payload.action === "create-batch") await checkSettings();
      const response = await fetch("/api/pricing-store-links", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId, ...payload }) });
      const result = await response.json() as { message?: string; url?: string;
        links?: { customerId: string; url: string; created: boolean }[] };
      if (!response.ok) throw new Error(result.message || "링크를 저장하지 못했습니다.");
      if (payload.action === "create-batch") {
        const rows = matchIssuedLinks(selectedCustomerIds, customers, result.links ?? []);
        if (!rows) throw new Error("발급 결과와 선택 매장이 다릅니다. 링크 목록을 확인해 주세요.");
        setBatch({ version: versionId, rows });
        setSelectedCustomerIds([]);
        setMessage(`${rows.length}곳 발급 완료 · 매장별로 링크를 복사해 주세요.`);
        await loadLinks();
        return;
      }
      const copyText = result.url;
      if (copyText) {
        setCreatedUrl(copyText);
        try {
          if (!await copyToClipboard(copyText)) throw new Error("복사 권한이 없어 문구를 복사하지 못했습니다.");
          setMessage("매장 링크를 만들고 복사했습니다.");
        } catch {
          setMessage("매장 링크는 만들어졌습니다. 아래 주소를 직접 복사해 주세요.");
        }
      } else setMessage("저장되었습니다.");
      await loadLinks();
    } catch (error) { setMessage(error instanceof Error ? error.message : "링크를 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  async function issueCompanyLinks() {
    if (!issueReady || busy || !await confirm({
      body: `회사 전체 거래처에 매장별 링크를 발급합니다. 이미 활성화된 같은 ${kind === "catalog" ? "전체 상품" : "문서"} 링크는 재사용합니다.`,
      confirmLabel: "전체 발급",
      title: "회사 전체 매장 링크 발급"
    })) return;
    setBusy(true); setMessage(""); setBatch(null); setCreatedUrl("");
    let afterId: string | null = null;
    let processed = 0;
    let created = 0;
    const output: string[] = [];
    try {
      await checkSettings();
      for (let page = 0; page < 1000; page += 1) {
        const params = new URLSearchParams({ companyId, customerPage: "1" });
        if (afterId) params.set("afterId", afterId);
        const pageResponse = await fetch(`/api/pricing-store-links?${params}`, { cache: "no-store" });
        const pageResult = await pageResponse.json() as { items?: Customer[]; nextCursor?: string | null;
          message?: string };
        if (!pageResponse.ok) throw new Error(pageResult.message || "거래처 목록을 불러오지 못했습니다.");
        const items = pageResult.items ?? [];
        if (!items.length) break;
        const response = await fetch("/api/pricing-store-links", { method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ companyId, action: "create-batch",
            customerIds: items.map((item) => item.id), ...issueBody }) });
        const result = await response.json() as { links?: { customerId: string; url: string;
          created: boolean }[]; message?: string };
        if (!response.ok) throw new Error(result.message || "링크를 발급하지 못했습니다.");
        if (result.links?.length !== items.length) throw new Error("발급된 링크 수가 거래처 수와 다릅니다.");
        const byCustomer = new Map(result.links.map((item) => [item.customerId, item]));
        for (const item of items) {
          const link = byCustomer.get(item.id);
          if (!link) throw new Error("매장별 링크를 확인하지 못했습니다.");
          const label = `${item.customer_name}${item.address ? ` · ${item.address}` : ""}`.replace(/\s+/g, " ");
          output.push(`${label}  ${link.url}`);
          if (link.created) created += 1;
        }
        processed += items.length;
        setCreatedUrl(output.join("\n"));
        setMessage(`${processed}곳 확인 · 새 링크 ${created}개. 각 매장에 해당 링크만 전달해 주세요.`);
        if (!pageResult.nextCursor) break;
        if (page === 999) throw new Error("거래처가 너무 많아 일부만 처리했습니다. 저장된 링크를 확인해 주세요.");
        afterId = pageResult.nextCursor;
      }
      if (!processed) setMessage("발급할 거래처가 없습니다.");
      else {
        try {
          if (!await copyToClipboard(output.join("\n"))) throw new Error("복사 권한이 없어 문구를 복사하지 못했습니다.");
          setMessage(`${processed}곳 확인 · 새 링크 ${created}개를 복사했습니다. 각 매장에 해당 링크만 전달해 주세요.`);
        } catch {
          setMessage(`${processed}곳 확인 · 새 링크 ${created}개. 아래 목록을 직접 복사해 주세요.`);
        }
      }
      await loadLinks();
    } catch (error) {
      setMessage(`${processed}곳까지 처리했습니다. ${error instanceof Error ? error.message : "나머지 링크를 처리하지 못했습니다."} 다시 시도하면 활성 링크를 재사용합니다.`);
    } finally { setBusy(false); }
  }
  async function showDetail(link: Link) {
    try {
      const response = await fetch(`/api/pricing-store-links?${base}&linkId=${encodeURIComponent(link.id)}`);
      const result = await response.json() as { events?: Event[]; items?: DetailItem[]; ledgerExposure?: string; message?: string };
      if (!response.ok) throw new Error(result.message || "열람 기록을 불러오지 못했습니다.");
      setDetail({ link, events: result.events ?? [], items: result.items ?? [], ledgerExposure: result.ledgerExposure });
    } catch (error) { setMessage(error instanceof Error ? error.message : "열람 기록을 불러오지 못했습니다."); }
  }
  const nowDay = new Date().toISOString().slice(0, 10);
  // API rows are newest first. Keep one current row per store in the daily UI;
  // older versions and revoke history remain unchanged on the server.
  const seenCustomers = new Set<string>();
  const latestLinks = links.filter(link => {
    if (seenCustomers.has(link.customerId)) return false;
    seenCustomers.add(link.customerId);
    return true;
  });
  const filteredLinks = latestLinks.filter(link => (!documentFilter || link.documentTitle === documentFilter) &&
    (!expiredOnly || Boolean(link.documentValidUntil && link.documentValidUntil < nowDay)) && (!unreadOnly || link.viewCount === 0));
  // CC-13: 매장별 링크 표도 공용 표(열 편집·너비·정렬·엑셀). 동작 버튼은 그대로.
  const linkColumns: CommonTableColumn<Link>[] = [
    { key: "customer", label: "매장", value: (link) => link.customerName, sortable: true, render: (link) => <Button size="inline" variant="link" onClick={() => void showDetail(link)} type="button">{link.customerName}</Button> },
    { key: "kind", label: "종류", value: (link) => link.kind === "catalog" ? "전체 상품" : "문서", sortable: true },
    { key: "document", label: "문서", value: (link) => link.kind === "catalog" ? "-" : `${link.documentTitle} v${link.documentVersion ?? ""}`, sortable: true },
    { key: "issued", label: "발행", value: (link) => link.issuedAt, sortable: true, render: (link) => new Date(link.issuedAt).toLocaleDateString("ko-KR") },
    { key: "activity", label: "공유 단계", value: (link) => link.stage, sortable: true, render: (link) => `${link.stage} · 주문 ${link.orderCount}건` },
    { key: "status", label: "상태", value: (link) => {
      if (link.revokedAt) return "회수됨";
      const notice = link.documentValidUntil ? documentExpiryNotice(link.documentValidUntil, nowDay) : null;
      return notice && notice.level !== "active" ? notice.label : "정상";
    }, sortable: true },
    { key: "actions", label: "동작", sortable: false, value: () => "", render: (link) => <span className="flex items-center gap-1"><Button size="sm" variant="outline" onClick={() => {
        setBatch(null); setCreatedUrl(link.url);
        void copyToClipboard(link.url).then((copied) => setMessage(copied ? "매장 링크를 복사했습니다." : "복사 권한이 없어 링크를 복사하지 못했습니다."))
          .catch(() => setMessage("복사 권한이 없어 위 주소를 직접 복사해 주세요."));
      }} type="button">복사</Button>
      <details className="relative"><summary aria-label={`${link.customerName} 링크 동작 더보기`} className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-md border border-slate-300 font-black" title="더보기">…</summary>
        <div className="absolute right-0 z-30 mt-1 grid min-w-32 gap-1 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void action({ action: "mark-sent", id: link.id })} title="직접 전달한 뒤에만 누르세요. 자동 발송하지 않습니다." type="button">전달 기록</Button>
          <Button size="sm" variant="outline" onClick={() => void documentOrderQr(link.url).then(dataUrl => setQr({ url: link.url, dataUrl })).catch(() => setMessage("QR을 만들지 못했습니다."))} type="button">QR 보기</Button>
          {!link.revokedAt ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void action({ action: "set-ordering", id: link.id, canOrder: !link.canOrder })} type="button">{link.canOrder ? "주문 끄기" : "주문 켜기"}</Button> : null}
        </div>
      </details></span> },
  ];
  return <div className="space-y-6">
    <header><h1 className="text-xl font-semibold">공개 범위 · 매장 링크</h1>
      <p className="text-sm text-slate-600">매장마다 별도 링크를 만듭니다. 받은 매장만 해당 매장의 주문과 내역을 볼 수 있습니다.</p></header>
    {message && <p role="status" className="rounded border p-3 text-sm">{message}</p>}
    {batch && batch.version === versionId && <section aria-label="매장별 발급 결과" className="space-y-2">
      {batch.rows.map(item => <div key={item.customerId} className="flex flex-wrap items-center gap-2 text-sm">
        <span className="min-w-0 flex-1 break-words">{item.name} · {item.created ? "새로 발급" : "기존 링크 재사용"}</span>
        <Button size="touch" variant="outline" onClick={() => void copyToClipboard(item.url)
          .then(ok => setMessage(ok ? "이 매장의 링크를 복사했습니다." : "아래 링크를 직접 복사해 주세요."))}>링크 복사</Button>
        <input aria-label={`${item.name} 매장 링크`} className="maju-input w-full" readOnly value={item.url} onFocus={event => event.currentTarget.select()} />
      </div>)}
    </section>}
    {createdUrl && <textarea aria-label="방금 만든 매장 링크" readOnly value={createdUrl} rows={Math.min(8, createdUrl.split("\n").length)}
      onFocus={(event) => event.currentTarget.select()} className="w-full rounded border p-2 text-sm" />}
    <section className="space-y-3 rounded border p-4"><h2 className="font-semibold">링크 만들기</h2>
      <div className="space-y-2 text-sm" aria-label="주문 설정 확인">
        <p>링크를 만들기 전에 배송 요일·마감·최소 주문금액을 확인해 주세요.</p>
        <NextLink className="inline-flex min-h-[44px] items-center underline" href={`/revenue/pricing/order-settings?${base}`}>주문 설정 열기</NextLink>
        <Button className="ml-2 min-h-[44px]" variant="outline" disabled={busy} onClick={() => { setBusy(true); setMessage(""); void checkSettings().catch(error => setMessage(error instanceof Error ? error.message : "설정을 다시 확인해 주세요.")).finally(() => setBusy(false)); }}>주문 설정 다시 확인</Button>
        {settingsNotice && <p role="status">{settingsNotice}</p>}
      </div>
      {catalogEnabled && <fieldset className="flex flex-wrap gap-4 text-sm"><legend className="font-medium">링크 종류</legend>
        <label className="flex min-h-11 items-center gap-2"><input type="radio" name="link-kind" checked={kind === "document"} onChange={() => { setBatch(null); setKind("document"); }} />문서 링크 (단가표·견적서)</label>
        <label className="flex min-h-11 items-center gap-2"><input type="radio" name="link-kind" checked={kind === "catalog"} onChange={() => { setBatch(null); setKind("catalog"); }} />전체 상품 링크 (문서 없이 유효기간 1년)</label></fieldset>}
      {kind === "document" && <><label className="block text-sm">문서 선택<select className="mt-1 w-full rounded border p-2" value={documentId}
        onChange={(event) => { setRequestedVersion(undefined); setDocumentId(event.target.value); setVersionId(""); }}>
        <option value="">문서 선택</option>{documents.map((item) => <option key={item.id} value={item.id}>{item.content.title}</option>)}
      </select></label>
      <label className="block text-sm">발행 버전<select className="mt-1 w-full rounded border p-2" value={versionId}
        onChange={(event) => setVersionId(event.target.value)}><option value="">발행 버전 선택</option>
        {versions.map((item) => <option key={item.id} value={item.id}>{item.content.title} · v{item.version}</option>)}</select></label></>}
      <div className="flex gap-2"><SearchInput aria-label="거래처 검색" className="min-w-0 flex-1 max-sm:!h-11" inputProps={{ disabled: busy }} value={customerQuery}
        onChange={(value) => { setBatch(null); setCustomerQuery(value); setCustomerId(""); setSelectedCustomerIds([]); setCustomers([]); setCustomersSearched(false); }} placeholder="매장 이름 검색" />
        <Button variant="outline" className="min-h-[44px]" disabled={busy} onClick={() => void searchCustomers()}>검색</Button></div>
      {customersSearched && !customers.length && <EmptyState message="검색된 거래처가 없습니다." description="검색어를 바꾸거나 거래처 등록 상태를 확인한 뒤 다시 검색해 주세요." action={<NextLink href="/" className="inline-flex min-h-[44px] items-center underline">거래처 등록 화면 열기</NextLink>} />}
      <select aria-label="링크를 받을 매장" className="w-full rounded border p-2" value={customerId}
        onChange={(event) => setCustomerId(event.target.value)}><option value="">매장 선택</option>
        {customers.map((item) => <option key={item.id} value={item.id}>{item.customer_name}</option>)}</select>
      <Button disabled={busy || !issueReady || !customers.some(customer => customer.id === customerId)} className="min-h-[44px]"
        onClick={() => void action({ action: "create", customerId, ...issueBody })}>링크 만들고 복사</Button>
      {customers.length > 0 && <div className="space-y-2 rounded border p-3 text-sm">
        <label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox"
          disabled={busy} checked={selectedCustomerIds.length === customers.length}
          onChange={(event) => setSelectedCustomerIds(event.target.checked ? customers.map((item) => item.id) : [])} />
          검색 결과 전체 선택 ({customers.length}곳)</label>
        <div className="grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">{customers.map((item) =>
          <label key={item.id} className="flex min-h-11 items-center gap-2"><input type="checkbox"
            disabled={busy} checked={selectedCustomerIds.includes(item.id)} onChange={(event) => setSelectedCustomerIds((old) =>
              event.target.checked ? [...old, item.id] : old.filter((id) => id !== item.id))} />
            {item.customer_name}</label>)}</div>
        <Button disabled={busy || !issueReady || selectedCustomerIds.length === 0}
          onClick={() => void action({ action: "create-batch", customerIds: selectedCustomerIds, ...issueBody })}>선택한 {selectedCustomerIds.length}곳 링크 일괄 발급</Button>
        <p className="text-slate-600">한 번에 최대 30곳의 검색 결과를 발급합니다. 각 링크는 해당 매장에만 전달해 주세요.</p>
      </div>}
      <div className="rounded border p-3 text-sm">
        <Button disabled={busy || !issueReady} variant="outline"
          onClick={() => void issueCompanyLinks()}>회사 전체 매장 링크 발급</Button>
        <p className="mt-2 text-slate-600">50곳씩 처리합니다. 중간에 끊겨 다시 눌러도 활성 링크를 재사용하며 자동 발송은 하지 않습니다.</p>
      </div>
    </section>
    <section className="space-y-3"><h2 className="font-semibold">매장별 링크</h2>
      {detailEnabled && <div className="grid gap-3 rounded border p-3 text-sm sm:grid-cols-3">
        <label>문서별<select className="mt-1 min-h-11 w-full rounded border px-2" value={documentFilter} onChange={event => setDocumentFilter(event.target.value)}><option value="">전체 문서</option>{Array.from(new Set(latestLinks.map(link => link.documentTitle))).map(title => <option key={title}>{title}</option>)}</select></label>
        <label className="flex min-h-11 items-center gap-2"><input checked={expiredOnly} onChange={event => setExpiredOnly(event.target.checked)} type="checkbox" />기간 지난 문서</label>
        <label className="flex min-h-11 items-center gap-2"><input checked={unreadOnly} onChange={event => setUnreadOnly(event.target.checked)} type="checkbox" />열람 0</label>
      </div>}
      {/* shared-ui-exception: CommonDataTable의 단일 emptyMessage 계약으로 로딩·빈 상태를 표시 */}
      <CommonDataTable phoneCards="compact" columns={linkColumns} emptyMessage={linksLoaded ? documentFilter || expiredOnly || unreadOnly ? "조건에 맞는 매장 링크가 없습니다." : "표시할 매장 링크가 없습니다. 등록된 거래처와 발행 버전을 확인해 주세요." : "불러오는 중…"} filename="매장링크.csv" rowKey={(link) => link.id} rows={filteredLinks} settingsKey={`store-links:${companyId || "me"}`} />
      <div className="flex gap-2"><Button disabled={page <= 1} variant="outline" onClick={() => setPage(page - 1)}>이전</Button>
        <span className="p-2">{page}페이지</span><Button disabled={!hasMore} variant="outline" onClick={() => setPage(page + 1)}>다음</Button></div>
    </section>
    {qr && <section aria-label="링크 QR" className="space-y-2 rounded border p-4"><h2 className="font-semibold">링크 QR</h2><img alt="선택 링크 QR" height={180} src={qr.dataUrl} width={180} /><p className="break-all text-sm">{qr.url}</p><Button variant="outline" onClick={() => setQr(null)}>닫기</Button></section>}
    {detail && <section aria-label="매장 링크 상세" className="space-y-5 rounded border bg-white p-4"><div><h2 className="font-semibold">{detailEnabled ? "매장 링크 상세" : "열람 기록"}</h2>
      <p className="text-sm text-slate-600">{detail.link.customerName} · {detail.link.documentTitle}{detail.link.documentVersion ? ` v${detail.link.documentVersion}` : ""}</p></div>
      {detailEnabled && <><dl className="grid gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-slate-600">열람</dt><dd className="font-semibold">{detail.link.viewCount}회</dd></div>
        <div><dt className="text-slate-600">주문</dt><dd className="font-semibold">{detail.link.orderCount}건</dd></div>
        <div><dt className="text-slate-600">상태</dt><dd className="font-semibold">{detail.link.canOrder ? "주문 가능" : "주문 중지"}</dd></div>
        <div><dt className="text-slate-600">거래원장</dt><dd className="font-semibold">{detail.ledgerExposure === "orders-only" ? "주문 기록만 표시" : "직접 노출 안 함"}</dd></div>
      </dl>
      <div><h3 className="font-semibold">보이는 품목 · 가격 출처</h3>{detail.items.length ? <ul className="mt-2 divide-y text-sm">{detail.items.map((item, index) => <li className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2" key={`${item.name}-${index}`}>
        <span className="min-w-0"><strong className="break-words">{item.name}</strong>{item.spec && <span className="block break-words text-slate-600">{item.spec}</span>}</span>
        <span className="shrink-0 text-right font-semibold">{{ promotion: "행사", store: "매장가", grade: "등급가", base: "기본가", edited: "직접 편집", document: "발행 문서" }[item.source]}</span>
      </li>)}</ul> : <p className="mt-2 text-sm text-slate-600">{detail.link.kind === "catalog" ? "전체 상품 링크는 현재 노출 중인 활성 상품을 보여 줍니다." : "이 링크에서 보이는 문서 품목이 없습니다."}</p>}</div></>}
      <div><h3 className="font-semibold">열람·주문 기록</h3><p className="text-sm text-slate-600">최근 50건 · 연결된 매장 링크 기준</p>
      {detail.events.length ? <ul className="mt-2 divide-y text-sm">{detail.events.map((event) => <li key={event.id} className="break-words py-2">
        {new Date(event.occurred_at).toLocaleString("ko-KR")} · {event.event_type} · {event.actor_name || event.device_class || ""}</li>)}</ul> : <p className="mt-2 text-sm text-slate-600">아직 열람·주문 기록이 없습니다.</p>}</div>
      <Button className="mt-2" variant="outline" onClick={() => setDetail(null)}>닫기</Button>
    </section>}
    {confirmDialog}
  </div>;
}
