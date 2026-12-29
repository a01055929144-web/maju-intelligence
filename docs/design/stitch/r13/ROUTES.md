# 13차 · 기존 화면 대조표

[StitchDesign 지침](DESIGN.md) · [현황판](../../../dispatch/board/2026-11-26-R19.md)

기준 main `ad2b0dd3`, 운영 `26996c13f`. 두 커밋의 화면 파일은 같다. 아래 104개는 Git에 있는 `app/**/page.tsx` 진입점이다. 쿼리별 화면·대화상자·기능 스위치·이전 경로는 각 행에서 나눠 확인한다. 리디렉션을 포함한 파일도 로그인이나 조건별 이동이 있을 수 있어 본문을 확인한다.

### 먼저 볼 화면

| 진입 | 390에서 먼저 보일 것 | 1440에서 지킬 것 |
| --- | --- | --- |
| /mobile/leads | 리드 검색과 다음 행동 | 권한과 기본 탭 |
| /orders | 건수·상태·선택 확인 | 목록 열, 출고·인쇄·엑셀 |
| /store?view=home | 배송일·마감·주문 | 회사별 홈 분기, 권한 |
| /store?view=order | 검색·담은 수량·주문 확인 | 단가 숨김, 기존 전환과 주문 동작 |

### 읽는 법

- 직접 참조는 파일에서 공용 UI 경로, PageHeader 또는 CommonDataTable을 찾은 결과다. 하위 부품이 사용하는 경우도 있으므로 미검출은 위반 판정이 아니다.
- 이동은 redirect 또는 permanentRedirect 호출을 찾은 결과다. 로그인·회사 선택·뒤로 가기가 끝난 뒤 도착 화면을 비교한다.
- 시안은 Stitch에 DESIGN.md와 업무별 문구를 함께 전달한다. 한 화면에 한 가지 변경만 검토하고 전후 이미지, 합성 시험 링크, 권한·빈 화면·실패 복구, 배포 SHA가 확인될 때만 완료로 바꾼다.

| 영역 | 페이지 원본 | 직접 참조 | 이동 | 390 · 1440 |
| --- | --- | --- | --- | --- |
| 관리자 | [admin/accounts](../../../../app/admin/accounts/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/billing](../../../../app/admin/billing/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/companies/[id]/profile](../../../../app/admin/companies/%5Bid%5D/profile/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/companies/[id]/setup](../../../../app/admin/companies/%5Bid%5D/setup/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/companies/new](../../../../app/admin/companies/new/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/companies](../../../../app/admin/companies/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/design](../../../../app/admin/design/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 관리자 | [admin/links](../../../../app/admin/links/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/login](../../../../app/admin/login/page.tsx) | 있음 | — | 대기 |
| 관리자 | [admin/map](../../../../app/admin/map/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/market-data](../../../../app/admin/market-data/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/operations](../../../../app/admin/operations/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin](../../../../app/admin/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/stores](../../../../app/admin/stores/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/system](../../../../app/admin/system/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/test-orders](../../../../app/admin/test-orders/page.tsx) | 있음 | 확인 필요 | 대기 |
| 관리자 | [admin/uploads](../../../../app/admin/uploads/page.tsx) | 있음 | 확인 필요 | 대기 |
| 업무·분석 | [assistant](../../../../app/assistant/page.tsx) | 있음 | 확인 필요 | 대기 |
| 거래처·구매 | [base-price-import/preview](../../../../app/base-price-import/preview/page.tsx) | 본문 확인 | — | 대기 |
| 계정·권한 | [change-password](../../../../app/change-password/page.tsx) | 있음 | — | 대기 |
| 영업·지도 | [crm/summary](../../../../app/crm/summary/page.tsx) | 있음 | — | 대기 |
| 영업·지도 | [crm/timeline](../../../../app/crm/timeline/page.tsx) | 있음 | — | 대기 |
| 거래처·구매 | [customer-items-import/preview](../../../../app/customer-items-import/preview/page.tsx) | 본문 확인 | — | 대기 |
| 거래처·구매 | [customers/data](../../../../app/customers/data/page.tsx) | 있음 | — | 대기 |
| 거래처·구매 | [customers/import](../../../../app/customers/import/page.tsx) | 있음 | — | 대기 |
| 홈·설정 | [dashboard/login](../../../../app/dashboard/login/page.tsx) | 있음 | — | 대기 |
| 홈·설정 | [dashboard](../../../../app/dashboard/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/account](../../../../app/dashboard/settings/account/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/advanced](../../../../app/dashboard/settings/advanced/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/company](../../../../app/dashboard/settings/company/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/leads](../../../../app/dashboard/settings/leads/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/maju](../../../../app/dashboard/settings/maju/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/messaging](../../../../app/dashboard/settings/messaging/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings](../../../../app/dashboard/settings/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/routes](../../../../app/dashboard/settings/routes/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/sales](../../../../app/dashboard/settings/sales/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/security](../../../../app/dashboard/settings/security/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/staff](../../../../app/dashboard/settings/staff/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 홈·설정 | [dashboard/settings/store-price-visibility](../../../../app/dashboard/settings/store-price-visibility/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 계정·권한 | [forgot-password](../../../../app/forgot-password/page.tsx) | 있음 | — | 대기 |
| 거래처·구매 | [import-row-editor/preview](../../../../app/import-row-editor/preview/page.tsx) | 본문 확인 | — | 대기 |
| 업무·분석 | [insights](../../../../app/insights/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 영업·지도 | [leads/[id]](../../../../app/leads/%5Bid%5D/page.tsx) | 본문 확인 | — | 대기 |
| 영업·지도 | [leads/permits](../../../../app/leads/permits/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 문서·공개 | [legal/privacy](../../../../app/legal/privacy/page.tsx) | 본문 확인 | — | 대기 |
| 문서·공개 | [legal/terms](../../../../app/legal/terms/page.tsx) | 본문 확인 | — | 대기 |
| 계정·권한 | [login](../../../../app/login/page.tsx) | 본문 확인 | — | 대기 |
| 계정·권한 | [login/preview](../../../../app/login/preview/page.tsx) | 본문 확인 | — | 대기 |
| 영업·지도 | [map/fullscreen](../../../../app/map/fullscreen/page.tsx) | 있음 | — | 대기 |
| 직원 모바일 | [mobile/field](../../../../app/mobile/field/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 직원 모바일 | [mobile/history](../../../../app/mobile/history/page.tsx) | 본문 확인 | — | 대기 |
| 직원 모바일 | [mobile/join](../../../../app/mobile/join/page.tsx) | 본문 확인 | — | 대기 |
| 직원 모바일 | [mobile/leads](../../../../app/mobile/leads/page.tsx) | 본문 확인 | — | 대기 |
| 직원 모바일 | [mobile/map](../../../../app/mobile/map/page.tsx) | 본문 확인 | — | 대기 |
| 직원 모바일 | [mobile](../../../../app/mobile/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 직원 모바일 | [mobile/register](../../../../app/mobile/register/page.tsx) | 있음 | 확인 필요 | 대기 |
| 직원 모바일 | [mobile/sales](../../../../app/mobile/sales/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 직원 모바일 | [mobile/today/cx108-preview](../../../../app/mobile/today/cx108-preview/page.tsx) | 본문 확인 | — | 대기 |
| 직원 모바일 | [mobile/today](../../../../app/mobile/today/page.tsx) | 있음 | 확인 필요 | 대기 |
| 업무·분석 | [operations/documents/[id]/print](../../../../app/operations/documents/%5Bid%5D/print/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 업무·분석 | [operations/documents](../../../../app/operations/documents/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 업무·분석 | [operations/inventory](../../../../app/operations/inventory/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 주문·출고 | [orders/fulfillment](../../../../app/orders/fulfillment/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 주문·출고 | [orders/notifications](../../../../app/orders/notifications/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 주문·출고 | [orders](../../../../app/orders/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 업무·분석 | [홈](../../../../app/page.tsx) | 있음 | — | 대기 |
| 거래처·구매 | [partners/new-stores](../../../../app/partners/new-stores/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 거래처·구매 | [partners/register](../../../../app/partners/register/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 문서·공개 | [pricing-document](../../../../app/pricing-document/page.tsx) | 본문 확인 | — | 대기 |
| 거래처·구매 | [purchasing/suppliers](../../../../app/purchasing/suppliers/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 문서·공개 | [q/[previewId]](../../../../app/q/%5BpreviewId%5D/page.tsx) | 본문 확인 | — | 대기 |
| 문서·공개 | [quote/[token]](../../../../app/quote/%5Btoken%5D/page.tsx) | 본문 확인 | — | 대기 |
| 문서·공개 | [reports/[id]](../../../../app/reports/%5Bid%5D/page.tsx) | 있음 | 확인 필요 | 대기 |
| 계정·권한 | [reset-password](../../../../app/reset-password/page.tsx) | 있음 | — | 대기 |
| 판매·가격 | [revenue/billing](../../../../app/revenue/billing/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/contacts](../../../../app/revenue/contacts/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pipeline](../../../../app/revenue/pipeline/page.tsx) | 있음 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pipeline/quotes/[id]](../../../../app/revenue/pipeline/quotes/%5Bid%5D/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pricing/catalog](../../../../app/revenue/pricing/catalog/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pricing/documents](../../../../app/revenue/pricing/documents/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pricing/explanation](../../../../app/revenue/pricing/explanation/page.tsx) | 있음 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pricing/fixed-items/import](../../../../app/revenue/pricing/fixed-items/import/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pricing/links](../../../../app/revenue/pricing/links/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pricing/margins](../../../../app/revenue/pricing/margins/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pricing/order-settings](../../../../app/revenue/pricing/order-settings/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pricing](../../../../app/revenue/pricing/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pricing/promotions](../../../../app/revenue/pricing/promotions/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/pricing/store-prices](../../../../app/revenue/pricing/store-prices/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/products/common-categories](../../../../app/revenue/products/common-categories/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/products](../../../../app/revenue/products/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 판매·가격 | [revenue/transactions](../../../../app/revenue/transactions/page.tsx) | 있음 | 확인 필요 | 대기 |
| 계정·권한 | [role-settings/preview](../../../../app/role-settings/preview/page.tsx) | 본문 확인 | — | 대기 |
| 영업·지도 | [routes/today](../../../../app/routes/today/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 영업·지도 | [sales/performance](../../../../app/sales/performance/page.tsx) | 있음 | 확인 필요 | 대기 |
| 계정·권한 | [settings/billing](../../../../app/settings/billing/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 계정·권한 | [signup](../../../../app/signup/page.tsx) | 있음 | — | 대기 |
| 매장 | [store/activate](../../../../app/store/activate/page.tsx) | 본문 확인 | — | 대기 |
| 매장 | [store/connection](../../../../app/store/connection/page.tsx) | 본문 확인 | — | 대기 |
| 매장 | [store/member-invite](../../../../app/store/member-invite/page.tsx) | 본문 확인 | — | 대기 |
| 매장 | [store/members](../../../../app/store/members/page.tsx) | 본문 확인 | — | 대기 |
| 매장 | [store](../../../../app/store/page.tsx) | 있음 | 확인 필요 | 대기 |
| 매장 | [store/phone-link](../../../../app/store/phone-link/page.tsx) | 본문 확인 | 확인 필요 | 대기 |
| 계정·권한 | [welcome](../../../../app/welcome/page.tsx) | 본문 확인 | — | 대기 |
| 계정·권한 | [workspaces](../../../../app/workspaces/page.tsx) | 있음 | 확인 필요 | 대기 |
