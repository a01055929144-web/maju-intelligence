"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { completeDocumentFontCSS } from "@/lib/pricing/document-export-fonts";
import {
  documentOutput,
  documentQrDisplay, type DocumentQrDisplay,
  refreshedDocumentVersion,
  printPages,
  koreaDay,
  parseDisplay,
  documentFooterTypography,
  type DocumentVersion,
  type DocumentOutput,
} from "@/domains/pricing/document";
import { useDocumentOrderFooter } from "./use-document-order-footer";
import { withOrderFooter } from "@/domains/pricing/document-order-footer";
import type { DocumentInfoItem } from "@/domains/pricing/document";
import { documentRequest } from "@/lib/pricing/document-client";
import { PricingDocumentOrderQr, type DocumentOrderQr } from "./pricing-document-order-qr";
import { Chip } from "@/components/ui/chip";
import { Button } from "./ui/button";
import { formatWon } from "@/domains/shared/money";
import { publishedPriceDirections } from "@/domains/pricing/storefront-price-direction";
import { PriceDirectionMark } from "./price-direction-mark";
import { PublicSheetMobilePreview } from "./public-pricing-document";
import { publicDocumentOutput } from "@/domains/pricing/document-share";

export function pricingPaperStyle(fontScale: number) {
  const tableScale = Math.min(fontScale, 1.15);
  return `.pricing-paper{width:210mm;min-height:297mm;height:297mm;padding:10mm;box-sizing:border-box;color:#111827}.pricing-paper .pricing-output-content{min-height:277mm}.pricing-output-content{min-height:260mm;display:flex;flex-direction:column;overflow-wrap:anywhere}.pricing-output-content th{background:white}.pricing-paper table{font-size:${Math.round(12 * tableScale)}px;line-height:${Math.round(16 * tableScale)}px}.pricing-paper table .text-xs{font-size:inherit;line-height:inherit}.pricing-paper .pricing-output-table td,.pricing-paper .pricing-output-table th{padding:3px 4px}.pricing-paper [data-indexed] .pricing-output-table td,.pricing-paper [data-indexed] .pricing-output-table th{padding:1px 4px}.pricing-paper table [data-document-price]{font-size:${Math.round(11 * tableScale)}px}.pricing-paper .pricing-output-grid{gap:3mm;margin-top:3mm;margin-bottom:3mm}.pricing-output-table td,.pricing-output-table th{min-width:0;overflow-wrap:anywhere;word-break:normal}.pricing-paper header{font-size:${Math.round(11 * fontScale)}px;line-height:${Math.round(16 * fontScale)}px}.pricing-paper h2{font-size:${Math.round(20 * fontScale)}px;line-height:${Math.round(24 * fontScale)}px}.pricing-paper h3{font-size:14px;line-height:18px}.pricing-paper footer{font-size:11px;line-height:16px}`;
}

export async function pricingPaperImage(paper: HTMLElement) {
  await document.fonts.ready;
  const { toPng, getFontEmbedCSS } = await import("html-to-image");
  const fontEmbedCSS = completeDocumentFontCSS(await getFontEmbedCSS(paper));
  return toPng(paper, { backgroundColor: "#ffffff", pixelRatio: 2, fontEmbedCSS });
}

type OutputLine = DocumentOutput["lines"][number];

/** 11/4: A4·휴대폰·편집 미리보기가 모두 쓰는 한 장. 회사 정보 줄, 행사 블록(카드/표), 품목 격자(1~3열). */
export function PageContent({
  data,
  page,
  pages,
  start = 0,
  qr,
  online = false,
  fontScale = 1,
  qrDisplay,
  orderInfo,
}: {
  data: DocumentOutput;
  page: number;
  pages: number;
  start?: number;
  qr?: DocumentOrderQr | null;
  online?: boolean;
  fontScale?: number;
  qrDisplay?: DocumentQrDisplay;
  orderInfo?: DocumentInfoItem[];
}) {
  const logoUrl = (data as DocumentOutput & { logoUrl?: string }).logoUrl;
  const accent =
    data.theme === "blue"
      ? "#1d4ed8"
      : data.theme === "green"
        ? "#047857"
        : "#1f2937";
  const savedDisplay = parseDisplay(data.display);
  const display = { ...savedDisplay, info: withOrderFooter(savedDisplay.info, orderInfo) };
  const headerInfo = display.info.filter((item) => item.place === "header");
  const footerInfo = display.info.filter((item) => item.place === "footer");
  const footerType = documentFooterTypography(display, fontScale);
  const promos = online ? data.lines.filter((l) => l.badge) : page === 1 ? data.lines.filter((l) => l.badge).slice(0, 6) : [];
  const promoSet = new Set(promos);
  const regular = data.lines.filter((l) => !promoSet.has(l));
  const columns = online ? 1 : Math.max(1, Math.min(3, display.columns || 1));
  const indexed = columns === 1 && !online;
  const perColumn = Math.ceil(regular.length / columns) || 0;
  const chunks = Array.from({ length: columns }, (_, i) => regular.slice(i * perColumn, (i + 1) * perColumn)).filter((chunk) => chunk.length);
  const price = (l: OutputLine) => (l.price !== null ? formatWon(l.price) : "—");
  const flyer = data.layout === "flyer";
  const qrSettings = qrDisplay || documentQrDisplay(display.qr);
  const qrPosition = online ? qrSettings.position : page === 1 ? "top-right" : "bottom-right";
  const qrMillimeters = { small: 30, normal: 30, large: 36 }[qrSettings.size];
  const qrLength = online ? `${{ small: 96, normal: 128, large: 160 }[qrSettings.size]}px` : `${qrMillimeters}mm`;
  const qrBlock = qr ? <div data-document-qr data-qr-position={qrPosition} data-qr-size={qrSettings.size} className={`flex items-center gap-3 ${qrPosition.endsWith("right") ? "flex-row-reverse" : ""}`}><img src={qr.dataUrl} width={128} height={128} alt={`${qr.customerName} 주문 링크 QR`} style={{ width: qrLength, height: qrLength }} className="shrink-0" /><p className="text-xs"><strong className="text-sm">더 많은 상품·오늘 가격 보러가기 →</strong><br />휴대폰 카메라로 찍으면 바로 열려요 (아이폰·안드로이드){qr.audience !== "public" ? <><br />{qr.customerName} 전용 · 다른 곳에 전달하지 마세요.</> : null}</p></div> : null;
  return (
    <div
      className="pricing-output-content"
      style={{ borderTop: `6px solid ${accent}` }}
    >
      {online && qrPosition.startsWith("top") ? qrBlock : null}
      <header className="space-y-1.5 border-b pb-3">
        {/* 11/4: 문서를 주는 회사가 먼저 눈에 들어오도록 회사명을 가장 크게 */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
          {logoUrl && (online || page === 1) ? <img alt={`${data.companyName} 로고`} className="h-12 w-auto max-w-[160px] shrink-0 object-contain" data-company-logo onError={(event) => { event.currentTarget.style.display = "none"; }} src={logoUrl} /> : null}
          <div className="min-w-0">
            <p className={online || page === 1 ? "text-2xl font-black leading-tight" : "text-base font-bold leading-tight"} style={{ color: accent }}>
              {data.companyName}
            </p>
            {(online || page === 1) && data.industry ? <p className="mt-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">{data.industry}</p> : null}
            {(online || page === 1) && headerInfo.length ? (
              <p className="mt-0.5 text-xs text-slate-700">{headerInfo.map((item) => `${item.label} ${item.value}`).join(" · ")}</p>
            ) : null}
          </div>
          </div>
          <div className="text-right text-xs">
            <p className={online || page === 1 ? "text-base font-bold" : "text-sm font-bold"}>{data.title}</p>
            <p>
              {data.version ? `버전 ${data.version}` : "작성 중"} · 발행 {koreaDay(new Date(data.publishedAt))} · 유효 {data.validUntil}
              {data.expired ? " 만료" : "까지"}
            </p>
          </div>
          {!online && qrPosition.startsWith("top") ? qrBlock : null}
        </div>
        {(online || page === 1) && data.recipient && <p>받는 곳: {data.recipient}</p>}
        {(online || page === 1) && data.contact && <p className="text-xs">{data.contact}</p>}
        {(online || page === 1) ? <p className="text-xs">{display.priceIncludesTax ? "과세 품목 부가세 포함" : "부가세 별도"}{display.showTaxType ? " · 면세 품목 별도 표시" : ""}</p> : null}
        {(online || page === 1) && data.expired && (
          <p className="font-semibold text-red-700">
            유효기간이 지나 가격을 표시하지 않습니다.
          </p>
        )}
      </header>
      {promos.length ? (
        <section className="my-3 rounded border border-amber-300 bg-amber-50 p-2">
          <p className="mb-1.5 text-xs font-bold text-amber-900">행사·임박 상품{promos.some(line => line.priceIncludesTax) ? " · 고정가(과세 품목 부가세 포함)" : ""}</p>
          {display.promoLayout === "table" && !flyer ? (
            <table className="pricing-output-table w-full table-fixed border-collapse text-left">
              <tbody>
                {promos.map((l, i) => (
                  <tr key={i}>
                    <td className="border-b border-amber-200 p-1 [overflow-wrap:anywhere]"><span className="mr-1 rounded bg-amber-200 px-1">{l.badge}</span>{l.displayName}<span data-document-spec className="block text-xs text-slate-600">{[l.spec, l.unit].filter(Boolean).join(" · ")}</span></td>
                    <td data-document-price className="border-b border-amber-200 p-1 text-right font-bold">{price(l)}<PriceDirectionMark direction={l.salesPriceDirection} />{display.showTaxType ? <span data-document-tax className="block text-xs font-normal">{l.taxType === "exempt" ? "면세" : "과세"}</span> : null}</td>
                    <td className="border-b border-amber-200 p-1 text-xs">{l.endsOn ? `${l.endsOn}까지` : ""}{l.remaining !== null ? ` · 남은 ${l.remaining}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className={`pricing-promo-cards grid gap-2 ${flyer ? "grid-cols-2" : "grid-cols-3"}`}>
              {promos.map((l, i) => (
                <article key={i} className={`rounded bg-white p-2 ${flyer ? "pricing-flyer-promo border-2 border-amber-300 p-3" : ""}`}>
                  <p className={flyer ? "text-lg font-black leading-tight" : "font-bold"}><span className="mr-1 rounded bg-amber-200 px-1 text-xs">{l.badge}</span>{l.displayName}</p>
                  <p data-document-spec className="text-xs">{l.spec} {l.unit}</p>
                  <p data-document-price className={flyer ? "mt-2 text-2xl font-black tabular-nums" : "font-bold"}>{price(l)}<PriceDirectionMark direction={l.salesPriceDirection} /></p>
                  {display.showTaxType ? <p data-document-tax className="text-xs">{l.taxType === "exempt" ? "면세" : "과세"}</p> : null}
                  <p className="text-xs">{l.endsOn ? `${l.endsOn}까지` : ""}{l.remaining !== null ? ` · 남은 ${l.remaining}` : ""}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}
      {data.layout === "cards" ? (
        <div className="my-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${online ? 1 : columns + 1}, minmax(0, 1fr))` }}>
          {regular.map((l, i) => (
            <article key={i} className="space-y-1 rounded border p-2">
              <h3 className="font-bold">{l.displayName}</h3>
              {l.brand && <p className="text-xs">{l.brand}</p>}
              <p data-document-spec className="text-xs">
                {l.spec} {l.unit}
              </p>
              {l.price !== null && <p data-document-price className="font-bold">{price(l)}<PriceDirectionMark direction={l.salesPriceDirection} /></p>}
              {display.showTaxType ? <p data-document-tax className="text-xs">{l.taxType === "exempt" ? "면세" : "과세"}</p> : null}
            </article>
          ))}
        </div>
      ) : (
        <div className="pricing-output-grid my-3 grid gap-3" data-indexed={indexed || undefined} style={{ gridTemplateColumns: `repeat(${chunks.length || 1}, minmax(0, 1fr))` }}>
          {chunks.map((chunk, c) => (
            <table className="pricing-output-table w-full table-fixed border-collapse text-left" key={c}>
              <colgroup>{(indexed ? [6, display.productWidth * 0.83, (100 - display.productWidth) * 0.83, 11] : [display.productWidth, 100 - display.productWidth]).map((width, i) => <col key={i} style={{ width: `${width}%` }} />)}</colgroup>
              <thead>
                <tr>
                  {(indexed ? ["No", "품목·규격·단위", "단가", "비고"] : ["품목·규격·단위", "단가"]).map((t) => (
                    <th key={t} className="border-b-2 p-1.5">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chunk.map((l, i) => (
                  <tr key={i}>
                    {indexed ? <td className="border-b p-1.5">{start + c * perColumn + i + 1}</td> : null}
                    <td className="min-w-0 border-b p-1.5 font-semibold [overflow-wrap:anywhere]">
                      <span className="line-clamp-2">{l.badge ? <span className="mr-1 rounded bg-amber-200 px-1 text-xs">{l.badge}</span> : null}{l.displayName}</span>
                      {l.brand ? <span className="block truncate font-normal text-xs">{l.brand}</span> : null}
                      {l.spec || l.unit ? <span data-document-spec className="block truncate font-normal text-xs text-slate-600">{[l.spec, l.unit].filter(Boolean).join(" · ")}{l.badge && l.endsOn ? ` · ${l.endsOn}까지` : ""}</span> : l.badge && l.endsOn ? <span className="block truncate font-normal text-xs text-slate-600">{l.endsOn}까지</span> : null}
                      {!indexed && display.showTaxType ? <span data-document-tax className="block font-normal text-xs">{l.taxType === "exempt" ? "면세" : "과세"}</span> : null}
                    </td>
                    <td data-document-price className="whitespace-nowrap border-b border-l px-1.5 py-1.5 text-right tabular-nums"><span data-document-price-value>{price(l)}</span><PriceDirectionMark direction={l.salesPriceDirection} /></td>
                    {indexed ? <td className="border-b p-1.5 text-xs">{display.showTaxType ? <span data-document-tax>{l.taxType === "exempt" ? "면세" : "과세"}</span> : null}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      )}
      {!data.lines.length && (
        <p className="py-8">표시 가능한 품목이 없습니다.</p>
      )}
      <footer className="mt-auto space-y-1.5 border-t pt-3 text-sm">
        {(online || page === pages) && footerInfo.length ? (
          <div className="grid grid-cols-2 gap-x-6 gap-y-0.5 text-xs">
            {footerInfo.map((item) => <p key={`${item.label}-${item.value}`}>{item.label} · {item.value}</p>)}
          </div>
        ) : null}
        {(online || page === pages) && data.footer ? <p className="whitespace-pre-wrap" data-document-footer style={{ fontSize: footerType.fontSize ?? undefined, fontWeight: footerType.bold ? 700 : undefined, lineHeight: footerType.fontSize ? `${footerType.lineHeight}px` : undefined }}>{data.footer}</p> : null}
        {qrPosition.startsWith("bottom") ? qrBlock : null}
        <p className="text-right text-xs">
          {page} / {pages}쪽
        </p>
      </footer>
    </div>
  );
}

export function PricingDocumentPreview({
  version,
  previousVersion,
  refresh,
  fontScale = 1,
  autoPrint = false,
  companyId,
  canManageLinks = false,
  publicSharingAvailable = false,
  salesLinkUrl,
  openPublicQr = false,
  orderFooterAvailable = false,
  qrDisplayAvailable = false,
  qrDisplayEditable = false,
  onQrSaved,
}: {
  version: DocumentVersion;
  previousVersion?: DocumentVersion | null;
  refresh?: () => Promise<DocumentVersion>;
  /** 11/4: 글자 크기 100%·115%·130% */
  fontScale?: number;
  /** 11/4: 상단 'A4 인쇄'로 열었을 때 바로 인쇄 창 */
  autoPrint?: boolean;
  companyId?: string;
  canManageLinks?: boolean;
  publicSharingAvailable?: boolean;
  salesLinkUrl?: string;
  openPublicQr?: boolean;
  orderFooterAvailable?: boolean;
  qrDisplayAvailable?: boolean;
  qrDisplayEditable?: boolean;
  onQrSaved?: (previousRevision: number, revision: number, settings: DocumentQrDisplay) => void;
}) {
  const [current, setCurrent] = useState(version),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [day, setDay] = useState(koreaDay());
  const [qr, setQr] = useState<DocumentOrderQr | null>(null);
  const orderFooter = useDocumentOrderFooter(companyId, qr?.audience === "public" ? undefined : qr?.customerId ?? version.content.customerId, orderFooterAvailable);
  const qrSettingsAvailable = qrDisplayAvailable && version.version > 0 && Boolean(companyId);
  const [qrSettings, setQrSettings] = useState(() => documentQrDisplay(version.content.display?.qr));
  const [savedQrSettings, setSavedQrSettings] = useState<DocumentQrDisplay | null>(null);
  const [qrRevision, setQrRevision] = useState<number | null>(null);
  const [qrMessage, setQrMessage] = useState("");
  const qrRead = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    let active = true;
    qrRead.current = Promise.resolve();
    setQrRevision(null);
    if (!qrSettingsAvailable) setQrSettings(documentQrDisplay(version.content.display?.qr));
    if (qrSettingsAvailable && companyId) {
      const loading = documentRequest<{ revision: number; settings: DocumentQrDisplay }>(companyId, "qr-display", { id: version.documentId }).then(({ result }) => {
        if (active) { setQrSettings(result.settings); setSavedQrSettings(result.settings); setQrRevision(result.revision); }
      }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "QR 표시 설정을 불러오지 못했습니다."); throw cause; });
      qrRead.current = loading;
      void loading.catch(() => undefined);
    }
    return () => { active = false; };
  }, [companyId, version.documentId, qrSettingsAvailable]);
  async function saveQrSettings() {
    if (!companyId || qrRevision === null || !qrDisplayEditable) return;
    setBusy(true); setError(""); setQrMessage("");
    try {
      const { result } = await documentRequest<{ previousRevision: number; revision: number; settings: DocumentQrDisplay }>(companyId, "save-qr-display", { id: version.documentId, expected: qrRevision, settings: qrSettings }, true);
      setQrRevision(result.revision); setQrSettings(result.settings); setSavedQrSettings(result.settings);
      onQrSaved?.(result.previousRevision, result.revision, result.settings);
      setQrMessage("QR 표시 설정을 저장했습니다. 게시 버전·링크·QR·가격은 유지됩니다.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "QR 표시 설정을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }
  const papers = useRef<Array<HTMLDivElement | null>>([]);
  // 로고는 실제로 불러와졌을 때만 그린다(없는 회사·기능 꺼짐은 404 → 아무것도 안 그림).
  const [logoSrc, setLogoSrc] = useState("");
  useEffect(() => {
    if (!companyId) return;
    let active = true;
    const image = new Image();
    image.onload = () => { if (active) setLogoSrc(image.src); };
    image.src = `/api/company-logo/${encodeURIComponent(companyId)}`;
    return () => { active = false; };
  }, [companyId]);
  const directions = publishedPriceDirections(current.content, previousVersion?.content ?? null);
  const output = { ...documentOutput(current, day, directions), ...(logoSrc ? { logoUrl: logoSrc } : {}) };
  const pages = printPages({
    ...output,
    display: { ...output.display, info: withOrderFooter(output.display.info, orderFooter.items) },
  }, fontScale, Boolean(qr));
  const alive = useRef(false), autoPrinted = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const cutoff = Date.parse(`${current.content.validUntil}T15:00:00Z`);
    if (cutoff <= Date.now()) return;
    const timer = window.setTimeout(() => setDay(koreaDay()), Math.min(2147483647, cutoff - Date.now()));
    return () => window.clearTimeout(timer);
  }, [current.content.validUntil, day]);
  const prepare = useCallback(async () => {
    await qrRead.current;
    await orderFooter.ready.current;
    const latest = refreshedDocumentVersion(version, refresh ? await refresh() : version);
    if (!alive.current) throw new Error("미리보기를 다시 열어 주세요.");
    flushSync(() => {
      setCurrent(latest);
      setDay(koreaDay());
    });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    return latest;
  }, [refresh, version, orderFooter.ready]);
  // 회사 자료함의 영업 표지·회사소개서를 견적서·단가표 앞뒤에 함께 인쇄(선택).
  const [companyDocs, setCompanyDocs] = useState<Array<{ id: string; kind: string; title: string; contentType: string; url: string }>>([]);
  const [attachIds, setAttachIds] = useState<string[]>([]);
  const [attachPages, setAttachPages] = useState<{ front: string[]; back: string[] }>({ front: [], back: [] });
  useEffect(() => {
    if (!companyId) return;
    let active = true;
    void fetch(`/api/company-documents?companyId=${encodeURIComponent(companyId)}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : { documents: [] })
      .then((payload) => { if (active) setCompanyDocs((payload.documents || []).filter((doc: { kind: string }) => doc.kind === "sales_flyer" || doc.kind === "company_intro")); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [companyId]);
  const renderAttachments = useCallback(async () => {
    const chosen = companyDocs.filter((doc) => attachIds.includes(doc.id));
    if (!chosen.length) { flushSync(() => setAttachPages({ front: [], back: [] })); return; }
    const { documentPageImages } = await import("@/lib/print/document-page-images");
    const rendered = await Promise.all(chosen.map(async (doc) => ({ doc, images: await documentPageImages(doc.url, doc.contentType) })));
    flushSync(() => setAttachPages({
      front: rendered.filter(({ doc }) => doc.kind === "sales_flyer").flatMap(({ images }) => images),
      back: rendered.filter(({ doc }) => doc.kind !== "sales_flyer").flatMap(({ images }) => images),
    }));
    await Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>("#pricing-print-root img[data-attach-page]")).map((img) => img.complete ? undefined : new Promise((resolve) => { img.onload = img.onerror = resolve; })));
  }, [attachIds, companyDocs]);
  const printDocument = useCallback(async () => {
    autoPrinted.current = true;
    setBusy(true); setError("");
    try {
      await prepare();
      try { await renderAttachments(); }
      catch { if (alive.current) setError("함께 인쇄할 자료를 열지 못해 견적서·단가표만 인쇄합니다."); flushSync(() => setAttachPages({ front: [], back: [] })); }
      if (alive.current) window.print();
    }
    catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : "인쇄할 수 없습니다."); }
    finally { if (alive.current) setBusy(false); }
  }, [prepare, renderAttachments]);
  useEffect(() => {
    if (!autoPrint || autoPrinted.current) return;
    const timer = window.setTimeout(() => { if (!autoPrinted.current) void printDocument(); }, 400);
    return () => window.clearTimeout(timer);
  }, [autoPrint, printDocument]);
  async function exportPage(index: number) {
    setBusy(true);
    setError("");
    try {
      await prepare();
      const paper = papers.current[index];
      if (!paper) throw new Error("페이지를 확인해 주세요.");
      const url = await pricingPaperImage(paper);
      const a = document.createElement("a");
      a.download = `document-v${current.version}-${index + 1}.png`;
      a.href = url;
      a.click();
    } catch (e) {
      setError(e instanceof Error ? e.message : "이미지 저장에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="pricing-document-preview space-y-4" aria-label="온라인·오프라인 미리보기">
      <div className="pricing-no-print flex flex-wrap items-center gap-3">
        <h2 className="font-bold">온라인·오프라인 미리보기</h2>
        <Button className="min-h-[44px]" variant="outline" disabled={busy} onClick={() => void printDocument()}>PDF·인쇄</Button>
        <span className="text-sm text-slate-600">
          PNG는 A4 페이지별로 저장합니다.
        </span>
        {companyDocs.length ? <div aria-label="함께 인쇄" className="flex w-full flex-wrap items-center gap-1.5" role="group">
          <span className="text-sm font-semibold text-slate-700">함께 인쇄</span>
          {companyDocs.map((doc) => <Chip aria-pressed={attachIds.includes(doc.id)} key={doc.id} onClick={() => setAttachIds((ids) => ids.includes(doc.id) ? ids.filter((id) => id !== doc.id) : [...ids, doc.id])} selected={attachIds.includes(doc.id)} type="button">
            {doc.kind === "sales_flyer" ? "앞" : "뒤"} · {doc.title}
          </Chip>)}
          <span className="text-xs text-slate-500">영업 표지는 맨 앞, 회사소개서는 맨 뒤에 붙습니다(PDF는 12쪽까지).</span>
        </div> : null}
      </div>
      {companyId && (canManageLinks || publicSharingAvailable || salesLinkUrl) && current.version > 0 ? <PricingDocumentOrderQr key={current.id} salesLinkUrl={salesLinkUrl} companyId={companyId} version={current} publicSharingAvailable={publicSharingAvailable} allowCustomerLink={canManageLinks} initiallyOpen={openPublicQr && publicSharingAvailable} onInsert={setQr} /> : null}
      {qrSettingsAvailable ? <div className="pricing-no-print flex flex-wrap items-center gap-3">
        <label>QR 위치<select aria-label="QR 위치" className="ml-2 min-h-[44px] rounded border px-2" disabled={busy || qrRevision === null || !qrDisplayEditable} value={qrSettings.position} onChange={event => { setQrSettings({ ...qrSettings, position: event.target.value as DocumentQrDisplay["position"] }); setQrMessage(""); }}><option value="bottom-left">왼쪽 아래</option><option value="bottom-right">오른쪽 아래</option><option value="top-right">오른쪽 위</option><option value="top-left">왼쪽 위</option></select></label>
        <label>QR 크기<select aria-label="QR 크기" className="ml-2 min-h-[44px] rounded border px-2" disabled={busy || qrRevision === null || !qrDisplayEditable} value={qrSettings.size} onChange={event => { setQrSettings({ ...qrSettings, size: event.target.value as DocumentQrDisplay["size"] }); setQrMessage(""); }}><option value="small">작게</option><option value="normal">보통</option><option value="large">크게</option></select></label>
        <Button className="min-h-[44px]" disabled={busy || qrRevision === null || !qrDisplayEditable || JSON.stringify(qrSettings) === JSON.stringify(savedQrSettings)} onClick={() => void saveQrSettings()} type="button" variant="outline">QR 표시 설정 저장</Button>
        <p role={qrMessage ? "status" : undefined} aria-label={qrMessage ? "QR 표시 설정 저장 결과" : undefined} className="text-sm">{qrMessage || (qrDisplayEditable ? "선택 후 저장하면 다음에 문서를 열어도 같은 표시를 사용합니다." : "표시 설정은 대표·관리자 또는 견적 작성자에게 요청해 주세요.")}</p>
      </div> : null}
      {(error || orderFooter.error) && (
        <p role="alert" className="pricing-no-print text-red-700">
          {error || orderFooter.error} 같은 버튼으로 다시 시도하거나 미리보기를 닫고 버전을 다시 선택해 주세요.
        </p>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[390px_minmax(0,1fr)]">
        <div className="pricing-no-print">
          <h3 className="mb-2 font-semibold">온라인 · 휴대폰</h3>
          <p className="mb-2 text-sm text-slate-600">점주가 링크·QR로 여는 휴대폰 화면과 같은 모양입니다.</p>
          <div aria-label="휴대폰 화면 미리보기" className="max-w-[390px] rounded-2xl border bg-slate-50 p-4 shadow" role="region">
            <PublicSheetMobilePreview document={{ ...publicDocumentOutput(current, day, directions), ...(logoSrc ? { logoUrl: logoSrc } : {}) }} footer={orderFooterAvailable && !orderFooter.error && orderFooter.items ? { status: "available", items: orderFooter.items } : null} />
          </div>
          <details className="mt-4" open>
            <summary className="min-h-11 cursor-pointer content-center font-semibold">온라인 · PC·문서 이미지</summary>
            <div className="pricing-online mt-2 max-w-[390px] rounded-2xl border bg-white p-3 shadow">
              <PageContent data={output} page={1} pages={1} qr={qr} qrDisplay={qrSettings} orderInfo={orderFooter.items} online />
            </div>
          </details>
        </div>
        <div className="min-w-0">
          <h3 className="pricing-no-print mb-2 font-semibold">오프라인 · A4</h3>
          <div className="overflow-x-auto">
            <div id="pricing-print-root">
              {attachPages.front.map((src, i) => <div key={`front-${i}`}><div className="pricing-paper pricing-attach-page bg-white"><img alt="" data-attach-page src={src} /></div></div>)}
              {pages.map((data, i) => (
                <div key={i}>
                  <div
                    className="pricing-paper bg-white shadow"
                    ref={(element) => {
                      papers.current[i] = element;
                    }}
                  >
                    <PageContent
                      data={data}
                      fontScale={fontScale}
                      qr={qr}
                      qrDisplay={qrSettings} orderInfo={orderFooter.items}
                      page={i + 1}
                      pages={pages.length}
                      start={pages
                        .slice(0, i)
                        .reduce((n, p) => n + p.lines.length, 0)}
                    />
                  </div>
                  <Button
                    variant="outline" disabled={busy}
                    onClick={() => void exportPage(i)}
                    className="pricing-no-print my-3 min-h-[44px]"
                  >
                    {i + 1}쪽 PNG 저장
                  </Button>
                </div>
              ))}
              {attachPages.back.map((src, i) => <div key={`back-${i}`}><div className="pricing-paper pricing-attach-page bg-white"><img alt="" data-attach-page src={src} /></div></div>)}
            </div>
          </div>
        </div>
      </div>
      <style>{`${pricingPaperStyle(fontScale)}.pricing-flyer-promo{break-inside:avoid;page-break-inside:avoid}.pricing-online .pricing-output-content{min-height:0}.pricing-online .pricing-output-grid,.pricing-online .pricing-promo-cards{grid-template-columns:minmax(0,1fr)!important}.pricing-online table{table-layout:auto}.pricing-online col{width:auto!important}.pricing-online [data-document-price]{white-space:nowrap;overflow-wrap:normal;text-align:right;width:1%}.pricing-online article [data-document-price]{width:auto}.pricing-online [data-document-spec]{overflow-wrap:anywhere}.pricing-preview-modal:has(.pricing-document-preview){margin:0!important;isolation:isolate;z-index:100}.pricing-preview-modal:has(.pricing-document-preview)>div:first-child{position:sticky;top:0;z-index:20;background:#fff;isolation:isolate}.pricing-attach-page{display:none}.pricing-attach-page img{width:100%;height:277mm;object-fit:contain}@page{size:A4;margin:0}@media print{.pricing-attach-page{display:block}body *{visibility:hidden!important}#pricing-print-root,#pricing-print-root *{visibility:visible!important}#pricing-print-root{position:absolute;left:0;top:0;width:210mm}#pricing-print-root .pricing-no-print{display:none!important}.pricing-paper{box-shadow:none!important;break-after:page;page-break-after:always}.pricing-no-print{display:none!important}#pricing-print-root>div:last-child .pricing-paper{break-after:auto;page-break-after:auto}.pricing-output-content th{position:static}}`}</style>
    </section>
  );
}
