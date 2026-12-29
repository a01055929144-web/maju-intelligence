import { kstToday } from "../shared/kst-date";
import { calculatePrice } from "./price-rules";
import { publicSalesPriceDirection, publishedPriceKey, type PublishedPriceDirectionMap } from "./storefront-price-direction";
export type DocumentKind = "sheet" | "quote";
export const FIXED_PROMOTION_PRICE_CONTRACT = "promotion-gross-v1";
export type PriceSource = "store" | "grade" | "base" | "edited";
export const PRICE_SOURCES: readonly string[] = ["store", "grade", "base", "edited"];
export type PrintLine = {
  productId: string;
  displayName: string;
  brand: string;
  spec: string;
  unit: string;
  price: number;
  /** Stored unit-price basis. Absent means the original, VAT-exclusive contract. */
  priceIncludesTax?: boolean;
  taxType: "taxable" | "exempt" | "unknown";
  visible: boolean;
  promotionId: string | null;
  startsOn: string | null;
  endsOn: string | null;
  remaining: number | null;
  badge: "" | "행사" | "임박";
  /** CC-30d: 이 줄 가격이 어디서 왔는지(편집 화면 배지용). 직접 고치면 "edited". 없으면 배지 없음. */
  priceSource?: PriceSource;
};
/** 11/4: 회사 정보에서 골라 넣는 줄(위쪽/아래쪽). 확정 시점 값으로 고정됩니다. */
export type DocumentInfoItem = { key: string; label: string; value: string; place: "header" | "footer" };
/** 11/4: 문서 보기 표시 — 품목 격자 열 수, 행사 블록 모양, 회사 정보 줄 */
/** autoPromos: 켜면 진행 중인 행사·임박을 문서에 자동으로 넣는다(CC-20). 꺼져 있으면 키 자체가 없다. */
export const DOCUMENT_QR_POSITIONS = ["bottom-left", "bottom-right", "top-right", "top-left"] as const;
export const DOCUMENT_QR_SIZES = ["small", "normal", "large"] as const;
export type DocumentQrDisplay = { position: typeof DOCUMENT_QR_POSITIONS[number]; size: typeof DOCUMENT_QR_SIZES[number] };
export function documentQrDisplay(value: unknown): DocumentQrDisplay {
  const d = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return { position: DOCUMENT_QR_POSITIONS.includes(d.position as DocumentQrDisplay["position"]) ? d.position as DocumentQrDisplay["position"] : "bottom-left",
    size: DOCUMENT_QR_SIZES.includes(d.size as DocumentQrDisplay["size"]) ? d.size as DocumentQrDisplay["size"] : "normal" };
}
export type DocumentDisplay = { qr?: DocumentQrDisplay; columns: 1 | 2 | 3; promoLayout: "cards" | "table"; info: DocumentInfoItem[]; productWidth: number; priceIncludesTax: boolean; showTaxType: boolean; autoPromos?: boolean; footerFontSize?: 12 | 14 | 16; footerBold?: boolean };
export const DEFAULT_DISPLAY: DocumentDisplay = { columns: 1, promoLayout: "cards", info: [], productWidth: 65, priceIncludesTax: false, showTaxType: false };
export const MAX_DOCUMENT_LINES = 300;
/** Bank details belong to the authenticated connected-store profile, never a document. */
export function isSettlementInfoKey(key: unknown) {
  return typeof key === "string" && /^settlement_(bank|account(?:_number|_holder)?)$/i.test(key.trim());
}
export function parseDisplay(value: unknown): DocumentDisplay {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...DEFAULT_DISPLAY, info: [] };
  const d = value as Record<string, unknown>;
  const columns = d.columns === 2 || d.columns === 3 ? d.columns : 1;
  const promoLayout = d.promoLayout === "table" ? "table" : "cards";
  const info = Array.isArray(d.info)
    ? d.info.slice(0, 24).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const i = item as Record<string, unknown>;
        if (isSettlementInfoKey(i.key)) return [];
        const label = typeof i.label === "string" ? i.label.trim() : "";
        const text = typeof i.value === "string" ? i.value.trim() : "";
        if ((i.place !== "header" && i.place !== "footer") || !label || label.length > 30 || !text || text.length > 200) return [];
        return [{ key: typeof i.key === "string" ? i.key.slice(0, 40) : "", label, value: text, place: i.place as "header" | "footer" }];
      })
    : [];
  const productWidth = typeof d.productWidth === "number" && Number.isFinite(d.productWidth) ? Math.max(45, Math.min(80, Math.round(d.productWidth))) : DEFAULT_DISPLAY.productWidth;
  return { ...(d.qr ? { qr: documentQrDisplay(d.qr) } : {}), columns, promoLayout, info, productWidth, priceIncludesTax: d.priceIncludesTax === true, showTaxType: d.showTaxType === true, ...(d.autoPromos === true ? { autoPromos: true } : {}),
    ...(d.footerFontSize === 12 || d.footerFontSize === 14 || d.footerFontSize === 16 ? { footerFontSize: d.footerFontSize } : {}), ...(d.footerBold === true ? { footerBold: true } : {}) };
}
export function documentFooterTypography(display: DocumentDisplay, fontScale = 1) {
  const fontSize = display.footerFontSize ? Math.round(display.footerFontSize * Math.max(1, fontScale)) : null;
  const bold = display.footerBold === true;
  return { fontSize, bold, lineHeight: fontSize ? Math.ceil(fontSize * 1.5) : 16,
    charactersPerLine: Math.max(1, Math.floor(60 * 11 / ((fontSize || 11) * (bold ? 1.05 : 1)))) };
}
export function documentDisplayPrice(price: number, taxType: PrintLine["taxType"], includesTax: boolean, storedIncludesTax = false) {
  return !storedIncludesTax && includesTax && taxType === "taxable" ? Math.round(price * 1.1) : price;
}
export type DocumentContent = {
  kind: DocumentKind;
  /** New documents opt in; copies and old publications retain their original contract. */
  priceContract?: typeof FIXED_PROMOTION_PRICE_CONTRACT;
  title: string;
  companyName: string;
  industry?: string;
  contact: string;
  recipient: string;
  footer: string;
  validUntil: string;
  theme: "blue" | "green" | "mono";
  layout: "auto" | "table" | "cards" | "flyer";
  showPrice: boolean;
  showBrand: boolean;
  showSpec: boolean;
  lines: PrintLine[];
  display?: DocumentDisplay;
  /** CC-19c: 가격 기준 마진 템플릿(없으면 기본). 일반 품목 가격을 이 템플릿으로 계산해 넣었다는 기록. */
  marginTemplateId?: string;
  /** CC-30d: 받는 매장(거래처). 있으면 가격이 매장 가격 > 등급가 > 기본가 순으로 정해진다. */
  customerId?: string;
};
export type DocumentDraft = {
  id: string;
  revision: number;
  content: DocumentContent;
  updatedAt: string;
  archivedAt?: string | null;
  recalculation?: import("./document-recalculation").DocumentRecalculation;
};
export type DocumentVersion = {
  id: string;
  documentId: string;
  version: number;
  revision: number;
  publishedAt: string;
  content: DocumentContent;
  unavailablePromotions: string[];
  promotionStock?: Record<string, number | null>;
};
export type CatalogChoice = {
  id: string;
  productCode?: string;
  name: string;
  displayName: string;
  brand: string;
  spec: string;
  unit: string;
  price: number;
  cost?: number;
  taxType: "taxable" | "exempt" | "unknown";
};

/** 판매 규격을 우선하고, 비어 있으면 상품 원장의 값·단위를 사용합니다. */
export function catalogDisplaySpec(row: {
  sales_spec?: string | null;
  spec_value?: number | string | null;
  spec_unit?: string | null;
}): string {
  const salesSpec = row.sales_spec?.trim();
  if (salesSpec) return salesSpec;
  return row.spec_value == null ? "" : `${row.spec_value}${row.spec_unit || ""}`;
}

/** 기존 문서의 스냅샷은 보존하고 비어 있는 초안 규격만 명시적으로 채웁니다. */
export function fillBlankDocumentSpecs(lines: readonly PrintLine[], catalog: readonly CatalogChoice[]): PrintLine[] {
  const specs = new Map(catalog.map((item) => [item.id, item.spec]));
  return lines.map((line) => (line.spec || "").trim() ? line : { ...line, spec: specs.get(line.productId) || "" });
}
export type Promotion = {
  id: string;
  productId: string;
  name: string;
  displayName: string;
  startsOn: string;
  endsOn: string;
  cost?: number;
  regularCost?: number;
  margin?: number;
  price: number;
  stock: number | null;
  perStoreLimit: number | null;
  allowSheet: boolean;
  badge: "행사" | "임박";
  revision: number;
  taxType: "taxable" | "exempt";
};
export function koreaDay(now = new Date()) {
  return kstToday(now);
}
export function countUnpublishedActivePromotions(
  draft: Pick<DocumentContent, "kind" | "lines">,
  latest: Pick<DocumentVersion, "content"> | null,
  promotions: readonly Pick<Promotion, "id" | "startsOn" | "endsOn" | "stock" | "allowSheet">[],
  day = koreaDay(),
) {
  if (draft.kind !== "sheet" || !latest) return 0;
  const draftIds = new Set(draft.lines.map((line) => line.promotionId).filter((id): id is string => id !== null));
  const publishedIds = new Set(latest.content.lines.map((line) => line.promotionId).filter((id): id is string => id !== null));
  return promotions.filter((promotion) => promotion.allowSheet && promotion.stock !== 0 && day >= promotion.startsOn && day <= promotion.endsOn
    && draftIds.has(promotion.id) && !publishedIds.has(promotion.id)).length;
}
/** Refresh availability and stock while keeping the draft's selected prices. */
export function withLivePromotions(
  version: DocumentVersion,
  promotions: readonly Pick<Promotion, "id" | "stock" | "startsOn" | "endsOn">[],
  day = koreaDay(),
): DocumentVersion {
  const byId = new Map(promotions.map((promotion) => [promotion.id, promotion]));
  const promotionIds = version.content.lines
    .map((line) => line.promotionId)
    .filter((id): id is string => id !== null);
  return {
    ...version,
    promotionStock: Object.fromEntries(
      promotions.map((promotion) => [promotion.id, promotion.stock]),
    ),
    unavailablePromotions: promotionIds.filter((id) => {
      const promotion = byId.get(id);
      return (
        !promotion ||
        promotion.stock === 0 ||
        day < promotion.startsOn ||
        day > promotion.endsOn
      );
    }),
  };
}
export function isId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
/** 사용자가 고칠 수 있는 입력 오류. API가 400 + 이 메시지 그대로 돌려준다(충돌·서버 오류와 구분). */
export class PricingInputError extends Error {}
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new PricingInputError("입력 내용을 확인해 주세요.");
  return value as Record<string, unknown>;
}
export function field(value: unknown, max: number, required = false, label = "") {
  if (typeof value !== "string" || (required && !value.trim()))
    throw new PricingInputError(label ? `'${label}' 칸을 입력해 주세요.` : "필수 항목과 입력 길이를 확인해 주세요.");
  if (value.trim().length > max)
    throw new PricingInputError(label ? `'${label}' 칸은 ${max}자까지 입력할 수 있습니다.` : "필수 항목과 입력 길이를 확인해 주세요.");
  return value.trim();
}
export function dateField(value: unknown) {
  const day = field(value, 10, true);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    Number.isNaN(Date.parse(day)) ||
    new Date(day).toISOString().slice(0, 10) !== day
  )
    throw new PricingInputError("날짜를 확인해 주세요.");
  return day;
}
export function money(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > 1e12
  )
    throw new PricingInputError("단가는 0~1조원의 정수 원으로 입력해 주세요.");
  return value;
}
/** A strict whitelist shared by storage and output. Never spread staff/catalog records. */
export function parseDocument(value: unknown): DocumentContent {
  const d = object(value);
  if (d.priceContract !== undefined && d.priceContract !== FIXED_PROMOTION_PRICE_CONTRACT)
    throw new PricingInputError("이 문서의 가격 방식은 현재 화면에서 편집할 수 없습니다. 화면을 새로고침해 주세요.");
  if (d.kind !== "sheet" && d.kind !== "quote")
    throw new PricingInputError("문서 종류를 확인해 주세요.");
  if (!Array.isArray(d.lines) || d.lines.length < 1 || d.lines.length > MAX_DOCUMENT_LINES)
    throw new PricingInputError(`품목은 1~${MAX_DOCUMENT_LINES}개를 선택해 주세요.`);
  const lines = d.lines.map((value, index) => {
    const l = object(value);
    if (l.taxType === "unknown")
      throw new PricingInputError(
        "과세 미확정 품목이 있습니다. 과세·면세를 확인한 후 저장해 주세요.",
      );
    if (
      !isId(l.productId) ||
      typeof l.visible !== "boolean" ||
      (l.taxType !== "taxable" && l.taxType !== "exempt") ||
      (l.promotionId !== null && !isId(l.promotionId))
    )
      throw new PricingInputError("품목을 확인해 주세요.");
    const promotional = l.promotionId !== null;
    return {
      productId: l.productId,
      displayName: field(l.displayName, 120, true, `${index + 1}번째 품목 이름`),
      brand: field(l.brand, 80, false, `${index + 1}번째 품목 브랜드`),
      spec: field(l.spec ?? "", 80, false, `${index + 1}번째 품목 규격`),
      unit: field(l.unit, 20, false, `${index + 1}번째 품목 단위`),
      price: money(l.price),
      ...(d.priceContract === FIXED_PROMOTION_PRICE_CONTRACT ? { priceIncludesTax: promotional } : {}),
      ...(typeof l.priceSource === "string" && PRICE_SOURCES.includes(l.priceSource) ? { priceSource: l.priceSource as PriceSource } : {}),
      taxType: l.taxType as "taxable" | "exempt",
      visible: l.visible,
      promotionId: l.promotionId,
      startsOn: promotional ? dateField(l.startsOn) : null,
      endsOn: promotional ? dateField(l.endsOn) : null,
      remaining:
        promotional && l.remaining !== null ? money(l.remaining) : null,
      badge:
        promotional && l.badge === "임박"
          ? ("임박" as const)
          : promotional
            ? ("행사" as const)
            : ("" as const),
    };
  });
  const keys = lines.map((l) => `${l.productId}:${l.promotionId}`);
  if (new Set(keys).size !== keys.length || !lines.some((l) => l.visible))
    throw new PricingInputError("중복 품목을 제거하고 표시할 품목을 선택해 주세요.");
  if (
    !["blue", "green", "mono"].includes(String(d.theme)) ||
    !["auto", "table", "cards", "flyer"].includes(String(d.layout)) ||
    [d.showPrice, d.showBrand, d.showSpec].some((v) => typeof v !== "boolean")
  )
    throw new PricingInputError("표시 설정을 확인해 주세요.");
  return {
    kind: d.kind,
    ...(d.priceContract === FIXED_PROMOTION_PRICE_CONTRACT ? { priceContract: FIXED_PROMOTION_PRICE_CONTRACT } : {}),
    title: field(d.title, 100, true, "문서 제목"),
    companyName: field(d.companyName, 100, true, "회사명"),
    ...(field(d.industry ?? "", 40, false, "업종") ? { industry: field(d.industry, 40, false, "업종") } : {}),
    contact: field(d.contact, 100, false, "담당·연락처"),
    recipient: field(d.recipient, 100, false, "받는 곳"),
    footer: field(d.footer, 400, false, "하단 안내"),
    validUntil: dateField(d.validUntil),
    theme: d.theme as DocumentContent["theme"],
    layout: d.layout as DocumentContent["layout"],
    showPrice: d.showPrice === true,
    showBrand: d.showBrand === true,
    showSpec: d.showSpec === true,
    lines,
    display: parseDisplay(d.display),
    ...(isId(d.marginTemplateId) ? { marginTemplateId: d.marginTemplateId } : {}),
    ...(isId(d.customerId) ? { customerId: d.customerId } : {}),
  };
}
/** Refresh live availability only for the selected, immutable publication. */
export function refreshedDocumentVersion(expected: DocumentVersion, received: DocumentVersion): DocumentVersion {
  if (received.id !== expected.id || received.documentId !== expected.documentId || received.version !== expected.version || received.revision !== expected.revision ||
    JSON.stringify(parseDocument(received.content)) !== JSON.stringify(parseDocument(expected.content)))
    throw new Error("게시 버전 달라졌습니다. 미리보기를 닫고 버전을 다시 선택해 주세요.");
  return { ...received, content: parseDocument(expected.content) };
}
export function visibleDocumentLines(version: DocumentVersion, day = koreaDay()) {
  const d = parseDocument(version.content);
  const currentStock = (line: PrintLine) =>
    line.promotionId &&
    version.promotionStock &&
    Object.prototype.hasOwnProperty.call(
      version.promotionStock,
      line.promotionId,
    )
      ? version.promotionStock[line.promotionId]
      : line.remaining;
  const visible = d.lines.filter(
    (l) =>
      l.visible &&
      (!l.promotionId ||
        (!version.unavailablePromotions.includes(l.promotionId) &&
          day >= l.startsOn! &&
          day <= l.endsOn! &&
          currentStock(l) !== 0)),
  );
  return { d, visible, currentStock };
}

export function documentOutput(version: DocumentVersion, day = koreaDay(), directions: PublishedPriceDirectionMap = new Map()) {
  const { d, visible, currentStock } = visibleDocumentLines(version, day);
  const expired = day > d.validUntil;
  return {
    title: d.title,
    companyName: d.companyName,
    industry: d.industry || "",
    contact: d.contact,
    recipient: d.recipient,
    footer: d.footer,
    validUntil: d.validUntil,
    version: version.version,
    publishedAt: version.publishedAt,
    ...(directions.previousPublishedAt ? { previousPricePublishedAt: directions.previousPublishedAt } : {}),
    expired,
    theme: d.theme,
    kind: d.kind,
    display: d.display || DEFAULT_DISPLAY,
    layout:
      d.layout === "auto"
        ? visible.length > 20
          ? "table"
          : "cards"
        : d.layout,
    lines: visible.map((l) => {
      const direction = publicSalesPriceDirection(directions.get(publishedPriceKey(l)));
      return {
        displayName: l.displayName,
        brand: d.showBrand ? l.brand : "",
        spec: d.showSpec ? l.spec : "",
        unit: d.showSpec ? l.unit : "",
        price: d.showPrice && !expired ? documentDisplayPrice(l.price, l.taxType, d.display?.priceIncludesTax || false, l.priceIncludesTax) : null,
        ...(l.priceIncludesTax !== undefined ? { priceIncludesTax: l.priceIncludesTax } : {}),
        taxType: l.taxType,
        badge: l.badge,
        endsOn: l.endsOn,
        remaining: currentStock(l),
        ...(direction ? { salesPriceDirection: direction } : {}),
      };
    }),
  };
}
export type DocumentOutput = ReturnType<typeof documentOutput>;
export function printPages(output: DocumentOutput, fontScale = 1, hasOrderQr = false) {
  const pages: DocumentOutput[] = [];
  const columns = Math.max(1, Math.min(3, output.display?.columns || 1));
  const scale = Math.max(1, fontScale);
  if (output.layout === "cards") {
    const capacity = Math.max(columns, Math.floor(4 * columns / scale) - (hasOrderQr ? columns : 0));
    for (let start = 0; start < output.lines.length; start += capacity) {
      pages.push({ ...output, lines: output.lines.slice(start, start + capacity) });
    }
    return pages.length ? pages : [{ ...output, lines: [] }];
  }
  const tableScale = Math.min(scale, 1.15);
  const mainHeight = Math.round(16 * tableScale);
  const rows = (text: string, width: number) => text.split("\n").reduce((n, line) => {
    // Conservative system-font widths: narrow ASCII must not consume a whole CJK cell.
    const units = line.split("").reduce((sum, char) => {
      const glyph = /[0-9]/.test(char) ? 0.6 : /[\s.,·]/.test(char) ? 0.35 : /[A-Za-z]/.test(char) && !/[MWmw]/.test(char) ? 0.85 : 1;
      return sum + glyph;
    }, 0);
    return n + Math.max(1, Math.ceil(units / width));
  }, 0);
  const headerInfo = output.display.info.filter(item => item.place === "header");
  const footerInfo = output.display.info.filter(item => item.place === "footer");
  // A4 minus 10mm on each side. Keep in sync with pricing-document-preview print CSS.
  const headingExtra = Math.max(0, rows(output.companyName, 28) - 1) * 30 + Math.max(0, rows(output.title, 40) - 1) * 24;
  const header = 100 + headingExtra + (output.industry ? 24 : 0) + (output.expired ? 24 : 0) +
    (output.recipient ? rows(output.recipient, 45) * 18 : 0) + (output.contact ? rows(output.contact, 45) * 16 : 0) +
    (headerInfo.length ? rows(headerInfo.map(item => `${item.label} ${item.value}`).join(" · "), 45) * 16 : 0);
  const footerType = documentFooterTypography(parseDisplay(output.display), fontScale);
  let footer = output.footer ? rows(output.footer, footerType.charactersPerLine) * footerType.lineHeight + 6 : 0;
  for (let i = 0; i < footerInfo.length; i += 2) {
    footer += Math.max(...footerInfo.slice(i, i + 2).map(item => rows(`${item.label} ${item.value}`, 26))) * 18;
  }
  const available = 277 * 96 / 25.4 - 44 - (hasOrderQr ? 150 : 0) - 30;
  const rowHeight = (line: DocumentOutput["lines"][number], count: number) => {
    const width = ((190 * 96 / 25.4 - (count - 1) * 12) / count) *
      (output.display.productWidth / 100) * (count === 1 ? 0.83 : 1) - 8;
    const mainChars = Math.max(4, Math.floor(width / Math.round(12 * tableScale)));
    const name = `${line.badge ? `${line.badge} ` : ""}${line.displayName}`;
    const textRows = Math.min(2, rows(name, mainChars)) + Number(Boolean(line.brand)) +
      Number(Boolean(line.spec || line.unit || (line.badge && line.endsOn))) + Number(count > 1 && output.display.showTaxType);
    return textRows * mainHeight + (count === 1 ? 3 : 7);
  };
  const promos = output.lines.filter(line => line.badge).slice(0, 6);
  const promoSet = new Set(promos);
  const tableLines = output.lines.filter(line => !promoSet.has(line));
  let promoHeight = 0;
  if (promos.length) {
    promoHeight = 56;
    if (output.layout === "flyer") {
      for (let i = 0; i < promos.length; i += 2) promoHeight += Math.max(...promos.slice(i, i + 2).map(line => rowHeight(line, 2) + 74));
    } else if (output.display.promoLayout === "cards") {
      for (let i = 0; i < promos.length; i += 3) promoHeight += Math.max(...promos.slice(i, i + 3).map(line => rowHeight(line, 3) + 40));
    } else promoHeight += promos.reduce((height, line) => height + (rows(`${line.badge} ${line.displayName}`, 18) + rows(`${line.spec} ${line.unit}`, 18)) * mainHeight + 7, 0);
  }
  // ponytail: at most 300 items; glyph estimates follow the printed table's clamp and truncate rules.
  const fits = (regular: DocumentOutput["lines"], isLast: boolean) => {
    const perColumn = Math.ceil(regular.length / columns);
    let tallest = 0;
    for (let i = 0; perColumn && i < regular.length; i += perColumn) {
      tallest = Math.max(tallest, regular.slice(i, i + perColumn).reduce((height, line) => height + rowHeight(line, columns), 0));
    }
    const first = pages.length === 0;
    return (first ? header + promoHeight : 70 + headingExtra) + tallest +
      (regular.length ? mainHeight + 8 : 0) + (isLast ? footer : 0) <= available;
  };
  for (let start = 0; start < tableLines.length;) {
    let end = start;
    while (end < tableLines.length && fits(tableLines.slice(start, end + 1), end + 1 === tableLines.length)) end++;
    const firstPromos = pages.length === 0 ? promos : [];
    if (end === start && !firstPromos.length) end++;
    pages.push({ ...output, lines: [...firstPromos, ...tableLines.slice(start, end)] });
    start = end;
  }
  return pages.length ? pages : [{ ...output, lines: promos }];
}
export function lineFromCatalog(item: CatalogChoice): PrintLine {
  return {
    productId: item.id,
    // 11/4: 노출 상품명이 비어 있으면 상품명으로 채워 둡니다(문서에서 바로 고칠 수 있음).
    displayName: (item.displayName || item.name || "").slice(0, 120),
    brand: item.brand,
    spec: item.spec,
    unit: item.unit,
    price: item.price,
    taxType: item.taxType,
    visible: true,
    promotionId: null,
    startsOn: null,
    endsOn: null,
    remaining: null,
    badge: "",
  };
}
export function withMargin(
  line: PrintLine,
  cost: number,
  margin: number,
  rounding = 10,
): PrintLine {
  return { ...line, price: calculatePrice(cost, margin, rounding) };
}
