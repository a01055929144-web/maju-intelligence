import { periodStatementsEnabled } from "@/lib/partner-ledger-period-statements";
import Link from "next/link";
import type { ReactNode } from "react";
import { STORE_VIEWS, storeNavigationGroups, type StoreView } from "@/lib/store-navigation";
import type { StorePortalAccount, StorePortalOrder } from "@/lib/store/07-store-portal";
import { formatWon } from "@/domains/shared/money";
import { StoreAddressManagementPanel } from "./store-address-management-panel";
import { StoreInformationPanel } from "./store-information-panel";
import { StoreCostPanel } from "./store-cost-panel";
import { StoreOrderReceiptAction } from "./store-order-receipt-action";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { StoreOrderHistory } from "./store-order-history";
import { StorePaymentStatusPanel } from "./store-payment-status-panel";
import type { readStorePaymentStatus } from "@/lib/store/07-store-payment-status";
import { EmptyState, ErrorState } from "./ui/state";
import { StoreSettlementAccountCard } from "./store-settlement-account-card";
import type { storeHomeOrderSummary } from "@/domains/order/store-home-order-summary";
import { buttonClass } from "@/components/ui/button";
import { StoreLogoutButton } from "./store-logout-button";
import { LogoutAllLink } from "./logout-all-link";
import { StoreOrderAutoOpen } from "./storefront/store-order-auto-open";
import { OrderStatusBadge } from "./orders/order-status-badge";
import { storePaymentDueBanner } from "@/domains/order/store-payment-due-banner";
import type { StoreHistoryPeriod } from "@/domains/order/store-history-period";
import { StorePaymentDueStrip } from "./store-payment-due-strip";
import { StoreMemberHistoryV2 } from "./store-member-history-v2";

const date = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" });
const dateTime = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" });
const linkClass = buttonClass({ variant: "outline", size: "touch" });

export function StoreMemberViews({ account, autoOrderEnabled = false, deliveryPhotosEnabled = false, documentView, historyDetails, historyError, homeOrder, latestPriceSheet, paymentSummary, paymentError, home, menu, orders, stores, homeV2 = false, infoV2 = false, unifiedMobileShell = false, view, today, historyPeriod = "month", historyFrom = "", historyTo = "" }: {
  account?: StorePortalAccount;
  autoOrderEnabled?: boolean;
  /** 12/21 스티치 store-info: 새 매장 화면(STORE_HOME_V2) 회사는 PC 2단 — 왼쪽 매장 정보, 오른쪽 계정·홈 화면 설치. */
  infoV2?: boolean;
  deliveryPhotosEnabled?: boolean;
  documentView?: ReactNode;
  historyError: boolean;
  historyDetails: boolean;
  homeOrder?: { error: boolean; href: string; cutoffRemaining?: string; summary: ReturnType<typeof storeHomeOrderSummary> };
  latestPriceSheet?: { href: string; orderHref?: string; title: string; validUntil: string };
  paymentSummary?: Awaited<ReturnType<typeof readStorePaymentStatus>>;
  paymentError?: boolean;
  homeV2?: boolean;
  today: string;
  historyPeriod?: StoreHistoryPeriod;
  historyFrom?: string;
  historyTo?: string;
  home: ReactNode;
  menu: string[];
  orders: StorePortalOrder[];
  stores: Array<{ key: string; name: string; href: string }>;
  view: StoreView;
  unifiedMobileShell?: boolean;
}) {
  const items = storeNavigationGroups[0].items;
  const current = STORE_VIEWS.indexOf(view);
  const orderDocuments = account?.documents.filter(document => document.canOrder) ?? [];
  const paymentBanner = homeV2 ? storePaymentDueBanner(paymentSummary, today) : null;
  const overdueOrderIds = homeV2 ? paymentSummary?.orders.filter(order =>
    order.unpaid > 0 && order.paymentDueDate && order.paymentDueDate < today).map(order => order.orderId) : undefined;
  return (
    <main className="w-full space-y-4 px-4 py-4 pb-24 sm:px-5 sm:pb-4 lg:px-6 lg:py-5 xl:px-8" data-testid="store-member-workspace">

      {stores.length > 1 && (
        <section aria-label="매장 고르기" className={account ? "space-y-2 sm:hidden" : "space-y-2"}>
          <h2 className="font-semibold">매장 고르기</h2>
          <div className="flex flex-wrap gap-2">
            {stores.map(store => <Link aria-current={account && store.key === `${account.companyId}:${account.storeAccountId}` ? "true" : undefined} className={linkClass} key={store.key} href={store.href}>{store.name}</Link>)}
          </div>
        </section>
      )}
      {account && (
        <section aria-label={items[current].label} className="space-y-4">
          <header className={unifiedMobileShell ? "hidden sm:block" : undefined}>
            <p className="text-sm text-slate-600">{account.customerName}</p>
            <h2 className="text-xl font-semibold">{items[current].label}</h2>
          </header>
          {view === "home" && homeV2 && paymentError ? <ErrorState bare message="결제 현황을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." /> : null}
          {view === "home" && paymentBanner ? <StorePaymentDueStrip account={account.settlementAccount} banner={paymentBanner} /> : null}
          {/* 12/28: 주문 행동이 맨 위. */}
          {view === "home" && homeOrder && <Card data-testid="store-home-order-card">
            <CardHeader><CardTitle>{homeOrder.error ? "주문 현황을 불러오지 못했습니다." : homeOrder.summary
              ? `내일 배송 주문 ${homeOrder.summary.itemCount}품목${homeOrder.summary.knownTotal === null ? "" : ` 합계 ${formatWon(homeOrder.summary.knownTotal)}${homeOrder.summary.hasMarketPrice ? " + 시가" : ""}`}${homeOrder.cutoffRemaining ? ` · 마감 ${homeOrder.cutoffRemaining}` : ""}`
              : "아직 주문 없음"}</CardTitle></CardHeader>
            <CardContent>{homeOrder.error
              ? <a className={linkClass} href="/store">다시 시도</a>
              : <Link className="maju-button-primary inline-flex min-h-11 items-center px-4" href={homeOrder.href}>{homeOrder.summary ? "이어서 담기" : "주문하기"}</Link>}
            </CardContent>
          </Card>}
          {view === "home" && latestPriceSheet && <Card data-testid="store-latest-price-sheet">
            <CardHeader><CardTitle>최신 유효 단가표</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm text-slate-600">{account.customerName}</p>
                <p className="font-semibold">{latestPriceSheet.title}</p>
                <p className="text-sm text-slate-600">유효기간 {latestPriceSheet.validUntil}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {latestPriceSheet.orderHref ? <Link className="maju-button-primary inline-flex min-h-11 items-center px-4" href={latestPriceSheet.orderHref}>주문하기</Link> : null}
                <Link className={linkClass} href={latestPriceSheet.href}>단가표 열기</Link>
              </div>
            </CardContent>
          </Card>}
          {view === "home" && (documentView ?? home)}
          {view === "order" && (() => {
            // 12/31 대표 "바로 주문 페이지만 보이면 되는데": 주문할 곳이 하나면 곧바로 연다. 여러 곳일 때만 고른다.
            const targets = [
              ...(account.catalogHref ? [{ href: account.catalogHref.replace("/store#", "/store?view=order#"), label: "전체 상품" }] : []),
              ...orderDocuments.map(document => ({ href: document.href.replace("/store#", "/store?view=order#"), label: document.title })),
            ];
            if (targets.length === 1) return <StoreOrderAutoOpen href={targets[0].href} />;
            return <Card>
              <CardHeader><CardTitle>어느 가격으로 주문할까요?</CardTitle></CardHeader>
              <CardContent>
                {targets.length ? <ul className="space-y-2">
                  {targets.map((target, index) => <li key={target.href}>{/* 해시 토큰은 마운트 때만 읽으므로 전체 이동 */}
                    <a className={index === 0 ? "maju-button-primary flex min-h-11 items-center px-3 text-sm" : linkClass} href={target.href}>{target.label}</a></li>)}
                </ul> : <EmptyState bare message="아직 주문 가능한 단가표가 없습니다." description="담당자에게 단가표나 주문 링크를 요청해 주세요." />}
              </CardContent>
            </Card>;
          })()}
          {view === "history" && (
            <>
            {homeV2 && paymentError ? <ErrorState bare message="결제 현황을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." /> : null}
            {homeV2 && paymentBanner ? <StorePaymentDueStrip account={account.settlementAccount} banner={paymentBanner} /> : null}
            {!homeV2 && (paymentError ? <ErrorState bare message="결제 현황을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." /> : paymentSummary ? <StorePaymentStatusPanel orders={orders} summary={paymentSummary} /> : null)}
            {homeV2 ? historyError ? <ErrorState bare message="주문 내역을 불러오지 못했습니다." /> : <StoreMemberHistoryV2 companyId={account.companyId} allowStatementDownload={historyDetails && account.canManageMembers && periodStatementsEnabled(account.companyId)}
              deliveryPhotosEnabled={deliveryPhotosEnabled} initialFrom={historyFrom} initialPeriod={historyPeriod} initialTo={historyTo}
              orders={orders} overdueOrderIds={overdueOrderIds} reorderHref={orderDocuments[0]?.href.replace("/store#", "/store?view=history#") ?? account.catalogHref?.replace("view=order", "view=history")}
              storeAccountId={account.storeAccountId} today={today} /> :
            <Card aria-label="주문 내역">
              <CardContent className="pt-4">
                {!historyDetails ? <StoreSettlementAccountCard account={account.settlementAccount} compact /> : null}
                {historyError ? <ErrorState bare message="주문 내역을 불러오지 못했습니다." /> : orders.length ? historyDetails ? (
                  <StoreOrderHistory companyId={account.companyId} deliveryPhotosEnabled={deliveryPhotosEnabled} orders={orders} reorderHref={orderDocuments[0]?.href.replace("/store#", "/store?view=history#") ?? account.catalogHref?.replace("view=order", "view=history")} settlementAccount={account.settlementAccount} storeAccountId={account.storeAccountId} />
                ) : (
                  <ul className="divide-y">
                    {orders.map(order => (
                      <li className="py-3 text-sm" key={order.id}>
                        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                          <span>{date.format(new Date(order.submitted_at))} · 배송 {order.delivery_date || "미정"}</span>
                          <span className="flex flex-wrap items-center gap-1"><OrderStatusBadge status={order.status} />{order.known_total === null ? null : <span>· {formatWon(order.known_total)}{order.has_market_price ? " + 시가" : ""}</span>}</span>
                        </div>
                        {order.document ? <details className="mt-3 rounded-lg border bg-white p-3" open={!order.document.receipt || order.document.receipt.revision !== order.document.revision}>
                          <summary className="cursor-pointer font-semibold">전표 {order.document.documentNumber}{order.document.totalAmount === null ? "" : ` · ${formatWon(order.document.totalAmount)}`}</summary>
                          <ul className="mt-3 space-y-1">{order.document.lines.map(line => <li className="flex justify-between gap-3" key={line.id}><span>{line.name}{line.specification ? ` · ${line.specification}` : ""} · {line.quantity}{line.unit}</span>{line.unitPrice === null || line.lineAmount === null ? null : <span>{formatWon(line.unitPrice)} · {formatWon(line.lineAmount)}</span>}</li>)}</ul>
                          {order.document.receipt?.revision === order.document.revision ? <p className={`mt-3 rounded-lg px-3 py-2 font-semibold ${order.document.receipt.status === "confirmed" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>{order.document.receipt.status === "confirmed" ? "이상 없음 확인됨" : "이상 있음 신고됨"} · {order.document.receipt.memberName} · {dateTime.format(new Date(order.document.receipt.confirmedAt))}{order.document.receipt.memo ? ` · ${order.document.receipt.memo}` : ""}</p> : order.status === "delivered" ? <>
                            {order.document.receipt ? <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 font-semibold text-amber-900">전표가 수정되어 다시 확인이 필요합니다.</p> : null}
                            <StoreOrderReceiptAction companyId={account.companyId} documentId={order.document.id} orderId={order.id} revision={order.document.revision} storeAccountId={account.storeAccountId} />
                          </> : <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-slate-700">배송 완료 뒤 수령 확인할 수 있습니다.</p>}
                        </details> : null}
                      </li>
                    ))}
                  </ul>
                ) : <EmptyState bare message="아직 주문 내역이 없습니다." />}
                {historyError && <a className={linkClass} href={menu[current]}>다시 시도</a>}
              </CardContent>
            </Card>
            }
            </>
          )}
          {view === "data" && <div id="store-costs" className="space-y-2">
            <h3 className="font-semibold">매장 원가관리</h3>
            <StoreCostPanel access={account.hasCostAccess
              ? { companyId: account.companyId, storeAccountId: account.storeAccountId, canManage: account.canManageMembers }
              : { message: "이 매장에서는 원가관리를 이용할 수 없습니다." }} />
          </div>}
          {view === "info" && infoV2 && <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
            <div className="min-w-0 space-y-4">
              {unifiedMobileShell && account.hasCostAccess && <Card><CardContent className="pt-4"><Link className={linkClass} href={menu[STORE_VIEWS.indexOf("data")]}>원가관리</Link></CardContent></Card>}
              <StoreInformationPanel autoOrderEnabled={autoOrderEnabled} companyId={account.companyId} storeAccountId={account.storeAccountId}
                canManageAddress={account.canManageAddress} canManageMembers={account.canManageMembers} />
              {account.canManageAddress && <div id="store-address-management" className="scroll-mt-24">
                <StoreAddressManagementPanel companyId={account.companyId} storeAccountId={account.storeAccountId} />
              </div>}
            </div>
            <aside aria-label="계정과 설치 안내" className="space-y-4">
              {account.canManageMembers && <Card><CardHeader><CardTitle>구성원</CardTitle></CardHeader><CardContent className="space-y-3">
                <p className="text-sm text-slate-600">점주가 직원을 초대하면 직원도 같은 매장으로 주문할 수 있습니다.</p>
                <Link className={buttonClass({ variant: "outline", size: "touch" })} href={`/store/members?${new URLSearchParams({ companyId: account.companyId, storeAccountId: account.storeAccountId })}`}>구성원 관리·직원 초대</Link>
              </CardContent></Card>}
              <Card><CardHeader><CardTitle>휴대폰 홈 화면에 두기</CardTitle></CardHeader><CardContent>
                <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
                  <li>휴대폰 기본 브라우저(크롬·사파리)로 이 화면을 엽니다.</li>
                  <li>공유 또는 ⋮ 메뉴에서 <strong>홈 화면에 추가</strong>를 누릅니다.</li>
                  <li>홈 화면의 MAJU 아이콘으로 열면 앱처럼 쓸 수 있습니다.</li>
                </ol>
                <p className="mt-2 text-xs text-slate-500">카카오톡 안에서 열린 화면에서는 홈 화면 추가가 되지 않습니다.</p>
              </CardContent></Card>
              <Card><CardHeader><CardTitle>계정</CardTitle></CardHeader><CardContent className="flex flex-wrap items-center gap-3">
                <StoreLogoutButton />
                <LogoutAllLink to="/store" />
              </CardContent></Card>
              {account.connectionEnabled && <p><Link className="inline-flex min-h-11 items-center text-sm font-bold text-rose-700 underline"
                href={`/store/connection?${new URLSearchParams({ companyId: account.companyId, storeAccountId: account.storeAccountId })}`}>매장 탈퇴</Link></p>}
            </aside>
          </div>}
          {view === "info" && !infoV2 && <>
            {unifiedMobileShell && account.hasCostAccess && <Card><CardContent className="pt-4"><Link className={linkClass} href={menu[STORE_VIEWS.indexOf("data")]}>원가관리</Link></CardContent></Card>}
            <StoreInformationPanel autoOrderEnabled={autoOrderEnabled} companyId={account.companyId} storeAccountId={account.storeAccountId}
              canManageAddress={account.canManageAddress} canManageMembers={account.canManageMembers} />
            {account.canManageAddress && <div id="store-address-management" className="scroll-mt-24">
              <StoreAddressManagementPanel companyId={account.companyId} storeAccountId={account.storeAccountId} />
            </div>}
            {account.connectionEnabled && <p className="pt-2"><Link className="inline-flex min-h-11 items-center text-sm font-bold text-rose-700 underline"
              href={`/store/connection?${new URLSearchParams({ companyId: account.companyId, storeAccountId: account.storeAccountId })}`}>매장 탈퇴</Link></p>}
            {/* ST-1: 휴대폰은 아래 메뉴에 자리가 없어 '내 매장' 맨 아래에 둔다(PC는 사이드바). */}
            <div className="border-t border-slate-200 pt-4 lg:hidden"><StoreLogoutButton /></div>
          </>}
        </section>
      )}
      {!unifiedMobileShell && <nav aria-label="매장 메뉴" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">
        {items.map((item, index) => <Link aria-current={index === current ? "page" : undefined} className={`flex min-h-11 items-center justify-center px-1 text-center text-xs font-semibold ${index === current ? "text-teal-800" : "text-slate-600"}`} href={menu[index]} key={item.active}>{item.label}</Link>)}
      </nav>}
    </main>
  );
}
