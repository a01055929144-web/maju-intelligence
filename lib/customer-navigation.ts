import { BarChart3, Boxes, Building2, CreditCard, Database, FileSpreadsheet, History, LayoutDashboard, LucideIcon, MapPinned, MessageSquareText, PackageSearch, Route, Settings, Store, Truck, Users } from "lucide-react";

import { isMenuAllowed } from "../domains/organization/permission-gate";
import type { RolePermissionKey } from "../domains/organization/role-settings";

// 권한별 PC 메뉴(대표 12/2): 권한 설정이 켜진 사람은 이 표의 권한이 있는 메뉴만 보인다. 표에 없는 메뉴(홈 등)는 항상 보인다.
const MENU_PERMISSIONS: Readonly<Record<string, RolePermissionKey | readonly RolePermissionKey[]>> = {
  "/leads": "sales_leads_map",
  "/revenue/contacts": "sales_leads_map",
  "/map": ["sales_leads_map", "delivery_app"],
  "/routes/today": "delivery_app",
  "/map?view=history": "delivery_app",
  "/dashboard/settings/company": "pc_access",
  "/dashboard/settings/staff": "manage_staff_permissions",
  "/": "export_data",
  "/customers/data": "export_data",
  "/settings/billing": "manage_staff_permissions",
  "/revenue/pricing": "cost_prices",
  "/revenue/pricing/catalog": "quotes_prices",
  "/revenue/pricing/documents": "quotes_prices",
  "/revenue/pricing/promotions": "quotes_prices",
  "/revenue/pricing/documents?tab=profile": "quotes_prices",
  "/orders": "orders_fulfillment",
  "/revenue/pricing/links": "orders_fulfillment",
  "/orders/fulfillment": "orders_fulfillment",
  "/revenue/products": "quotes_prices",
  "/crm/timeline": ["customer_contacts", "sales_leads_map"],
  "/purchasing/suppliers": "cost_prices",
  "/operations/inventory": "vouchers_money",
  "/operations/documents": "vouchers_money",
  "/revenue/transactions": "vouchers_money"
};

export type CustomerWorkspaceKey =
  | "dashboard"
  | "customers-summary"
  | "customers"
  | "routes"
  | "routes-today"
  | "delivery-history"
  | "territory"
  | "revenue"
  | "sales-contacts"
  | "suppliers"
  | "product-catalog"
  | "product-standards"
  | "erp-documents"
  | "inventory"
  | "sales-performance"
  | "revenue-ledger"
  | "billing"
  | "assistant"
  | "report"
  | "settings"
  | "settings-staff"
  | "data"
  | "data-management";

export type CustomerNavigationItem = {
  readonly active: CustomerWorkspaceKey;
  readonly badge?: string;
  readonly children?: readonly CustomerNavigationItem[];
  readonly description: string;
  readonly href: string;
  readonly icon: LucideIcon;
  readonly label: string;
  readonly workspaceRoles?: readonly string[];
};

export type CustomerNavigationGroup = {
  readonly label: string;
  readonly items: CustomerNavigationItem[];
};

export const customerNavigationGroups: CustomerNavigationGroup[] = [
  {
    label: "홈",
    items: [
      { active: "dashboard", description: "오늘 확인할 영업·배송 업무", href: "/dashboard", icon: LayoutDashboard, label: "홈" }
    ]
  },
  {
    label: "영업",
    items: [
      { active: "dashboard", description: "신규 개업·영업 후보 (화면 위에서 전환)", href: "/leads", icon: Building2, label: "리드" },
      { active: "sales-contacts", description: "컨택·방문 기록과 후속 연락 일정", href: "/revenue/contacts", icon: MessageSquareText, label: "영업 기록" }
    ]
  },
  {
    label: "물류",
    items: [
      { active: "dashboard", description: "영업 후보와 배송 현황 통합 지도", href: "/map", icon: MapPinned, label: "지도" },
      { active: "routes-today", description: "오늘 배송 순서와 완료 상태", href: "/routes/today", icon: Route, label: "오늘 코스" },
      { active: "delivery-history", description: "날짜별 운행·배송 완료 기록", href: "/map?view=history", icon: History, label: "배송 이력" }
    ]
  },
  {
    label: "설정",
    items: [
      { active: "settings", description: "회사 정보·주문·권역·문자 발송", href: "/dashboard/settings/company", icon: Settings, label: "회사 정보" },
      { active: "settings-staff", description: "직원 이름, 권한과 담당 업무", href: "/dashboard/settings/staff", icon: Users, label: "직원·권한" },
      {
        active: "data",
        children: [
          { active: "data", description: "상품·거래처·거래 자료 등록", href: "/", icon: FileSpreadsheet, label: "새로 가져오기" },
          { active: "data-management", description: "가져오기 이력과 오류 확인", href: "/customers/data", icon: Database, label: "업로드 이력" }
        ],
        description: "자료 가져오기와 처리 이력",
        href: "/",
        icon: FileSpreadsheet,
        label: "데이터 가져오기"
      },
      { active: "billing", description: "요금제, 등록 카드와 결제 내역", href: "/settings/billing", icon: CreditCard, label: "구독·결제" },
    ]
  }
  // 단체메시지는 카카오 연동 범위가 확정될 때까지 메뉴에도 "준비 중" 항목을 만들지 않습니다.
];

export const holdNavigationGroups: CustomerNavigationGroup[] = [
  {
    label: "ERP",
    items: [
      { active: "inventory", description: "현재고와 실사", href: "/operations/inventory", icon: Boxes, label: "재고", workspaceRoles: ["owner", "manager"] },
      { active: "erp-documents", description: "매출·매입·반품 전표", href: "/operations/documents", icon: FileSpreadsheet, label: "매입·매출관리", workspaceRoles: ["owner", "manager"] },
      { active: "revenue-ledger", description: "기존 매출 거래 자료", href: "/revenue/transactions", icon: History, label: "매출 자료", workspaceRoles: ["owner", "manager"] }
    ]
  }
];

const coreErpItems: CustomerNavigationItem[] = [
  { active: "product-catalog", description: "전체 상품과 가져오기 이력", href: "/revenue/products", icon: PackageSearch, label: "상품관리", workspaceRoles: ["owner", "manager", "sales"] },
  { active: "customers", description: "매출처 정보와 계약 단가", href: "/crm/timeline", icon: Store, label: "매출처", workspaceRoles: ["owner", "manager", "sales"] },
  { active: "suppliers", description: "매입처와 원가", href: "/purchasing/suppliers", icon: Truck, label: "매입처", workspaceRoles: ["owner", "manager"] }
];

const pricingNavigationGroup: CustomerNavigationGroup = {
  label: "판매",
  items: [
    { active: "revenue", description: "엑셀과 직접 입력으로 매입가 변경", href: "/revenue/pricing", icon: BarChart3, label: "매입가 업로드", workspaceRoles: ["owner", "manager"] },
    { active: "revenue", children: [
      { active: "revenue", description: "기본 판매가와 상품 카탈로그", href: "/revenue/pricing/catalog", icon: BarChart3, label: "판매가·카탈로그", workspaceRoles: ["owner", "manager"] },
      { active: "revenue", description: "견적서와 단가표 문서", href: "/revenue/pricing/documents", icon: FileSpreadsheet, label: "견적서·단가표", workspaceRoles: ["owner", "manager", "sales"] },
      { active: "revenue", description: "행사와 임박 판매가", href: "/revenue/pricing/promotions", icon: BarChart3, label: "행사·임박", workspaceRoles: ["owner", "manager", "sales"] },
    ], description: "판매가·문서·행사 관리", href: "/revenue/pricing/catalog", icon: BarChart3, label: "가격 관리", workspaceRoles: ["owner", "manager", "sales"] },
    { active: "revenue", description: "로고·회사명·연락처·하단 문구", href: "/revenue/pricing/documents?tab=profile", icon: Settings, label: "인쇄 기본값", workspaceRoles: ["owner", "manager"] }
  ]
};

const orderNavigationGroup: CustomerNavigationGroup = {
  label: "주문",
  items: [
    // 11/3: 주문 설정은 설정 > 회사 정보 '주문' 탭으로 옮겼습니다(정보를 한 곳에서 입력).
    { active: "revenue", description: "매장 주문 접수·확인·배송 관리", href: "/orders", icon: Store, label: "주문 관리", workspaceRoles: ["owner", "manager", "sales"] },
    { active: "revenue", description: "매장 주문 링크 관리", href: "/revenue/pricing/links", icon: Store, label: "링크 관리", workspaceRoles: ["owner", "manager"] }
  ]
};
// 12/1 대표: 주문 관리에서 들어가는 출고 준비가 메뉴에 없음. 출고 준비 기능이 켜진 회사에서만, 페이지 권한(가격 관리자·영업·기사, 대표 12/2 "PC 화면은 일단 다 열기")과 같게 보여 줍니다.
const partnerReferralItem: CustomerNavigationItem = { active: "sales-contacts", description: "QR 제휴 혜택으로 들어온 매장 상담", href: "/partners/referrals", icon: MessageSquareText, label: "받은 상담", workspaceRoles: ["owner", "manager", "sales"] };
const storeInquiryItem: CustomerNavigationItem = { active: "sales-contacts", description: "QR·단가표에서 들어온 매장 문의와 처리 이력", href: "/partners/inquiries", icon: MessageSquareText, label: "매장 문의", workspaceRoles: ["owner", "manager", "sales"] };
const fulfillmentNavigationItem: CustomerNavigationItem = { active: "revenue", description: "배송일별 품목 합계·출처별 인쇄", href: "/orders/fulfillment", icon: Truck, label: "출고 준비", workspaceRoles: ["owner", "manager", "sales", "driver"] };

export function getCustomerNavigationGroups(includeHoldModules = false, workspaceRole?: string, pricingEnabled = false, storeOrderingEnabled = false, newOrderCount?: number | "unavailable", orderFulfillmentEnabled = false, rolePermissions?: readonly RolePermissionKey[], newInquiryCount?: number, partnerReferralsEnabled = false, storeInquiriesEnabled = false) {
  const [today, sales, routes] = customerNavigationGroups;
  // 12/28: 연락 전 매장 문의가 있으면 [리드]에 배지(문의 목록은 리드 화면 맨 위).
  const inquiryBadge = newInquiryCount && newInquiryCount > 0 ? (newInquiryCount > 99 ? "99+" : String(newInquiryCount)) : undefined;
  const salesItems = [...sales.items, ...(storeInquiriesEnabled ? [{ ...storeInquiryItem, badge: inquiryBadge }] : []), ...(partnerReferralsEnabled ? [partnerReferralItem] : [])];
  // 메뉴가 없는 화면(기능 OFF인데 숫자가 오는 경우)은 예전처럼 [리드]에 배지.
  const groups = [today, { ...sales, items: !storeInquiriesEnabled && inquiryBadge ? salesItems.map(item => item.href === "/leads"
    ? { ...item, badge: `문의 ${inquiryBadge}` } : item) : salesItems }];
  if (pricingEnabled) groups.push(pricingNavigationGroup);
  if (pricingEnabled && storeOrderingEnabled) groups.push({ ...orderNavigationGroup,
    items: orderNavigationGroup.items.map(item => item.href !== "/orders" ? item : { ...item,
      badge: newOrderCount === "unavailable" ? "조회 실패" : typeof newOrderCount === "number" && Number.isInteger(newOrderCount) && newOrderCount > 0
        ? newOrderCount > 99 ? "99+" : String(newOrderCount) : undefined }).flatMap(item => item.href === "/orders" && orderFulfillmentEnabled ? [item, fulfillmentNavigationItem] : [item]) });
  groups.push(routes);
  const erpItems = [
    ...coreErpItems,
    ...(includeHoldModules ? holdNavigationGroups[0].items : [])
  ];
  if (erpItems.length) groups.push({ label: "ERP", items: erpItems });
  // 권한 설정이 켜진 사람: 권한이 기준(예전 직책 규칙은 쓰지 않는다). 하위 메뉴도 같은 규칙.
  if (rolePermissions) {
    const allowed = (item: CustomerNavigationItem) => isMenuAllowed(MENU_PERMISSIONS[item.href], rolePermissions);
    return groups.map((group) => ({
      ...group,
      items: group.items.filter(allowed).map((item) => item.children ? { ...item, children: item.children.filter(allowed) } : item).filter((item) => !item.children || item.children.length > 0)
    })).filter((group) => group.items.length > 0);
  }
  if (!workspaceRole) return groups;
  const roleAllowed = (item: CustomerNavigationItem) => !item.workspaceRoles || item.workspaceRoles.includes(workspaceRole);
  return groups.map((group) => ({
    ...group,
    items: group.items.filter(roleAllowed).map((item) => item.children ? { ...item, children: item.children.filter(roleAllowed) } : item).filter((item) => !item.children || item.children.length > 0)
  })).filter((group) => group.items.length > 0);
}

/** Expands each group's items into a flat leaf-item list — items with children contribute their children, not the parent. */
export function flattenCustomerNavigationItems(groups: CustomerNavigationGroup[] = customerNavigationGroups): CustomerNavigationItem[] {
  return groups.flatMap((group) => group.items.flatMap((item) => (item.children && item.children.length ? item.children : [item])));
}

export function getCustomerWorkspaceLabel(active: CustomerWorkspaceKey) {
  return flattenCustomerNavigationItems([...getCustomerNavigationGroups(true), customerNavigationGroups[3]]).find((item) => item.active === active)?.label || "지도";
}

export function getCustomerQuickActions() {
  return [
    { active: "dashboard" as const, helper: "오늘 할 일", href: "/dashboard", icon: LayoutDashboard, label: "오늘 현황" },
    { active: "dashboard" as const, helper: "신규·영업 후보", href: "/leads", icon: Building2, label: "리드" },
    { active: "dashboard" as const, helper: "통합 지도", href: "/map", icon: MapPinned, label: "지도" },
    { active: "routes-today" as const, helper: "배송 순서", href: "/routes/today", icon: Route, label: "오늘 코스" }
  ];
}

export const customerUtilityActions = {
  assistant: { icon: MessageSquareText, label: "AI" },
  settings: { icon: Settings, label: "설정" }
};
