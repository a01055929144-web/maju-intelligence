# CX-S2 회사 경계 감사

기준 2648d06f. 아래는 경로별 정적 분류다. S는 getRequestAuthScope, M은 매장 회원 조회, D는 직접 supabaseRequest, C는 company_id 문자열, H는 위 표식 없이 별도 핸들러로 위임하거나 독립 응답하는 경로다. 표식은 권한 통과 증명이 아니다.

|등급|판정과 근거|
|---|---|
|P0|타사 비공개 데이터 접근이 입증된 사례 없음. 하위 RPC 전체의 격리 인증은 보류.|
|P1|요청 회사로 타사 쓰기가 입증된 사례 없음. lib/auth.ts getRequestAuthScope 고객 분기는 customerSession.companyId를 반환한다. lib/auth-site.ts에서 두 세션이 있고 사이트 불명·회사 불일치면 ambiguous로 거절한다.|
|P2|domains/pricing/company-sales-link.ts의 co- 코드는 회사 ID를 복원하는 공개 라우팅 값이다. app/api/public/store-inquiries/route.ts POST → lib/store-inquiries.ts resolveStoreInquiryCompany는 코드 또는 slug 하나와 기능 허용을 검사한다. 링크 소지자 신원은 증명하지 않는다. GET·변경은 별도로 세션 범위를 사용한다. 타사 코드를 합성 입력해도 관리자 승격 불가를 시험했다.|
|P3|app/c/[slug]/route.ts는 companyIdBySalesSlug 후 resolveCompanySalesLink, app/s/[code]/route.ts는 영업 코드·문서 단축 링크·주문 토큰을 분기한다. 주문 링크는 복원한 회사와 링크 ID를 응답과 재대조한다. app/api/public/quotes/[token]/route.ts → lib/store.ts → lib/sales/public-quote-read.ts는 공개·만료 조건으로 토큰을 찾은 뒤 회사와 견적 양쪽으로 품목을 제한한다.|

직접 요청 중 회사 열 문자열이 없는 예외 점검 경로는 아래 D 단독 또는 D 포함·C 제외 행이다. company-links의 전체 회사 목록은 관리자 전용, admin/shared-place-diagnostic은 전사 진단, price-sheets/move-category와 reorder-folder는 RPC p_company에 세션 범위를 전달한다. pricing-documents/shopping-cart, storefront/cart, routes/delivery-completions는 하위 호출의 객체 귀속 추가 검토 대상이다. 반대로 C가 있어도 모든 쿼리가 안전하다는 뜻은 아니다. store-activity는 base 문자열, mobile/driver-sales-stops는 salesEligibleLeadFilter로 범위를 조합한다.

## 경로별 근거 (app/api 기준, 각 경로 끝에 /route.ts)
- S address-search/reverse
- S address-search
- H admin/accounts
- H admin/billing
- H admin/companies/kind
- H admin/companies
- H admin/distributor-industries
- H admin/industry-backfill
- DC admin/leads/semas-dry-run
- DC admin/leads/store-area-backfill
- H admin/leads/store-area-profile
- H admin/login
- H admin/logout
- H admin
- D admin/shared-place-diagnostic
- H admin/staff-accounts
- H admin/staff-invitations
- H admin/store-connections
- H admin/stores/status
- H admin/system
- DC admin/test-orders
- S analytics/drop-funnel
- S analyze
- S assistant/drafts
- H auth/change-password
- H auth/forgot-password
- H auth/google/callback
- H auth/google/start
- H auth/invite-phone
- H auth/kakao/callback
- H auth/kakao/start
- H auth/logout-all
- H auth/naver/callback
- H auth/naver/start
- H auth/reset-password
- C billing/callback
- S billing/status
- S billing/subscription
- S briefing
- S business-documents/[id]/actions
- S business-documents/[id]
- S business-documents
- S business-number-exceptions
- S business-partners/new-stores
- S business-partners
- S business-search
- S company-documents
- H company-job-titles
- SD company-links
- H company-logo/[companyId]
- S company-profile/file
- S company-profile
- SDC company-recontact-rules
- S company-sales-link
- H company-signup
- H cron/business-status
- H cron/gov-sync
- C cron/lead-industry
- H cron/order-push
- H cron/recommend-refresh
- S customer-attachments/file
- S customer-attachments/upload
- S customer-messages/send
- S customer-operations
- S customer-operations/summary
- S customer/business-status
- S customer/churn-risk
- H customer/company/close
- H customer/dashboard
- SC customer/data-consistency
- DC customer/delivery-alerts
- SDC customer/fixed-items-import
- S customer/history-status
- SDC customer/industry-baskets
- H customer/login
- H customer/logout
- H customer/me
- S customer/message-templates
- DC customer/order-notification-count
- DC customer/order-push
- H customer/order-quantity-controls
- DC customer/role-settings
- H customer/route-units
- H customer/security/sensitive-access-logs/export
- H customer/security/sensitive-access-logs
- H customer/settings
- DC customer/staff-access
- H customer/staff-invitations
- H customer/store-notifications
- H customer/store-price-visibility
- SDC customer/structured-field-records
- H customer/telegram-discover
- H customer/telegram-test
- H customer/territories
- H customer/workspaces
- S customers/[id]/contacts/[contactId]
- S customers/[id]/contacts
- S customers/[id]/contract-prices
- S customers/[id]/order-status
- S customers/[id]/owner-mobile
- SDC customers/[id]/sales-activity
- H customers/[id]/store-staff-invites
- S customers/[id]/summarize-reviews
- S customers/[id]/sync-reviews
- S customers/bulk-clear-assignment
- S customers/bulk-grade
- S customers/bulk-manager
- S customers/bulk-vehicle
- S customers/coordinates
- SDC customers/delivery-stop-photos
- SDC customers/fixed-items
- S customers/items/import
- SDC customers/manual-coordinate
- S customers/merge
- S customers/price-sheet
- S customers/relationship-status
- S customers
- SDC customers/sales-summary
- S delivery-vehicle-master
- S delivery-vehicles
- SDC erp/import
- S excel-mapping-presets
- DC field-records
- S field-records/upload-urls
- S fuel/opinet
- H health
- S inventory/documents/[id]
- S inventory
- S leads/[id]/favorite
- S leads/[id]/status
- S leads/actions/void
- S leads/bulk-enrichment
- S leads/customer-links
- SDC leads/delivery-results
- DC leads/distributors/kakao
- SDC leads/dm-template
- S leads/favorites
- SDC leads/fields
- SDC leads/gov-sync-overview
- DC leads/import-distributors
- S leads/industry-kakao
- S leads/link-reviews
- S leads/outreach-policy
- S leads/permits/[id]/action
- S leads/permits/[id]/actions
- S leads/permits/[id]/business-hours
- S leads/permits/[id]/convert
- S leads/permits/[id]/do-not-contact
- S leads/permits/[id]/enrich
- SDC leads/permits/[id]/history
- S leads/permits/[id]/instagram-candidates
- S leads/permits/[id]
- S leads/permits/[id]/source-disclosure
- S leads/permits/[id]/store-signup
- S leads/permits/gov-sync
- S leads/permits/keyword-search-regions
- S leads/permits/keyword-search
- H leads/permits/keyword-volume/debug
- S leads/permits/keyword-volume
- S leads/permits/nearby
- S leads/permits/recommend-refresh
- S leads/permits
- S leads/permits/sales-area-stats
- S leads/permits/seoul-sync
- S leads/permits/sources
- H leads/permits/sync
- H leads/place-links/naver-debug
- SDC leads/route-stops
- S leads
- SDC leads/sales-route-plan
- H map-diagnostics
- H map/filter-presets
- DC margin-templates/customers
- DC margin-templates/prices
- DC margin-templates
- SDC mobile/driver-route-actions
- SDC mobile/driver-sales-stops
- SDC mobile/driver-stop-contact
- SDC mobile/driver-stop-outcomes
- SDC mobile/driver-visit-materials/photo
- SDC mobile/driver-visit-materials
- S mobile/my-sales-records
- SDC mobile/store-access-password
- S mobile/visit-route-path
- S ocr/business-license
- SDC orders/delivery-photos
- S orders/fulfillment
- SDC orders
- S partner-ledger
- S payment-terms
- SDC price-sheets/categories
- S price-sheets/costs/date-batches
- SC price-sheets/costs
- SDC price-sheets/excluded-codes
- SDC price-sheets/folder-order
- S price-sheets/links
- SD price-sheets/move-category
- SDC price-sheets/products
- SDC price-sheets/receipts
- SD price-sheets/reorder-folder
- S price-sheets
- H pricing-document-acceptance
- SDC pricing-documents/catalog-index
- H pricing-documents/order-intent
- H pricing-documents/public
- S pricing-documents
- D pricing-documents/shopping-cart
- H pricing-documents/shopping-catalog
- SDC pricing-order-settings
- SDC pricing-store-links
- S product-catalog/imports
- S product-catalog/master
- S product-catalog
- S product-categories/matches
- S product-suppliers/[id]/contacts/[contactId]
- S product-suppliers/[id]/contacts
- S product-suppliers/[id]
- DC promotion-audience
- H public/quotes/[token]
- S public/store-inquiries
- S report
- S revenue/pipeline
- S revenue/transactions/match
- S revenue/transactions
- SDC route-stops
- S routes/batch-distance
- S routes/confirm-order
- SD routes/delivery-completions
- SDC routes/delivery-import
- S routes/distance
- S routes/geocode
- S routes/history
- S routes/sequence
- S routes/today
- S sales-kit/file
- SDC sales-kit/price-sheet-links
- S sales-kit
- H sales-kpi
- S sales-quotes/[id]/accept
- S sales-quotes/[id]
- S sales-quotes/photos
- S sales-quotes
- H staff/invite-preview
- H staff/location/batch
- H staff/location/device-token
- S staff/location
- SDC store-activity
- DC store-grades
- SDC store-invite-codes
- SDC store-prices
- S store-signups
- H store/accounts/activate
- H store/accounts/provision
- M store/address
- H store/connect
- M store/connection
- H store/costs/import
- H store/costs
- MDC store/delivery-info
- M store/information/attachments
- M store/information
- H store/logout
- H store/members/accept
- M store/members
- MDC store/order-delivery-photos
- M store/order-payment-due
- MDC store/order-receipts
- H store/phone-link
- MDC store/price-search
- H store/profile
- M store/settlement-account
- DC storefront/bundles
- D storefront/cart
- H storefront/catalog
- M storefront/fixed-board
- H storefront/line-requests
- DC storefront/recipes
- DC storefront
- S upload-history
- S visits
- S visits/timeline

## 조회별 재검토 및 관제 수정 후보

- S에서 body/query 회사는 선택 요청이다. 고객 단독이면 헤더 admin도 고객으로 남는다. 관리자 세션만 있는 경우 대상 회사를 지정할 수 있어 각 핸들러의 역할 검사가 필요하다. M은 요청 회사·매장 조합을 회원 조회에 전달한다. 예: store/order-receipts는 getStoreMemberContext로 검증한다. C만 있는 행은 값의 출처 미확인, H는 인증 누락 판정을 유보한다.
- company-links GET의 companies 목록은 회사 조건 없이 관리자 단독 세션을 요구한다. admin/shared-place-diagnostic의 company_lead_search_regions·delivery_territory_areas·companies는 getAdminSession 뒤 전사 집계용이다. 일반 세션에 재사용 금지. 공개 견적의 최초 sales_quotes 조회는 회사 조건 없이 공개 유효 토큰으로 결정한다. 신규 시험은 그 다음 companies.id와 sales_quote_items의 회사·견적 복합 조건까지 실제 조회 함수에서 검사한다.
- storefront/cart는 readStorefront의 회사·거래처와 활성 회원을 대조하고 읽기·저장 RPC에 회사/매장/사용자를 전달한다. pricing-documents/shopping-cart는 getPublicDocumentOrderContext와 회원 회사가 같아야 하며 회원 매장의 수량만 문서 품목과 교차한다. 문서 자체의 타 지점 열람 허용 여부는 별도 계약 확인 필요. tests/store-portal-source-documents.test.ts는 활성화 원본의 회사·계정·거래처와 폐기 여부를 대조한다.
- routes/delivery-completions → application/delivery/complete-order-delivery.ts는 고객 세션 회사와 입력을 대조하고 배차·거래처·주문·메모·첨부·완료 이력을 모두 actor 회사로 제한한다. 완료 RPC에도 같은 회사를 전달한다.
- 관제탑만 수정 검토할 파일: lib/store-inquiries.ts(공개 코드 위조 방지 필요 여부), app/api/pricing-documents/shopping-cart/route.ts(타 지점 문서 정책), lib/auth.ts(관리자 대상 선택). 현재 타사 접근 재현 전으로 수정 확정 없음. QR 영업 코드와 달리 lib/pricing/store-link-token.ts는 서명과 해시를 사용한다. 전체 위임 함수 내부의 동적 SQL과 실제 RLS는 이 정적 목록 및 합성 시험의 보증 밖이다.

## H 단독 77개 재분류 (위 경로 기준)

|경로 묶음|수|회사 결정 출처 및 예외|
|---|---:|---|
|admin 전체|15|아래 관리자 표. 대상 회사는 관리자 확인 뒤 선택|
|auth 전체|11|OAuth state·초대·비밀번호 복구 증명 또는 기존 로그인 주체. start는 인증 시작이며 회원 귀속은 callback에서 판정|
|company-job-titles·customer 전체·customers 하위|19|고객 세션 회사. 로그인·로그아웃은 세션 발급/해제, workspaces는 사용자 소속 선택, 매장 직원 초대는 담당 거래처 검사|
|company-logo·company-signup|2|공개 로고만 경로 ID로 조회, 신규 회사 등록은 생성 경계|
|cron 전체|4|예약 실행 권한 뒤 배치별 회사 순회. 개별 작업 내부 조건은 미확인|
|health|1|공개 상태 집계. 전사 진단 수치 공개 범위 검토 P2|
|leads 3개·map-diagnostics|4|디버그는 requireAdminSession, permits/sync POST는 비활성 응답으로 조회 없음. 전국 인허가 원본과 회사별 영업상태 구분|
|map/filter-presets·sales-kpi|2|고객 세션의 회사·사용자|
|pricing-document-acceptance·pricing-documents 3개·public/quotes|5|문서 토큰에서 회사 결정. shopping-catalog는 매장 회원 추가 확인. 견적은 신규 시험 참조|
|staff 전체|3|초대 미리보기는 초대 증명, 기기 발급·폐기는 고객 세션, batch는 lib/staff-location-device-token.ts에서 만료·폐기 검사 후 해시로 회사와 사용자 복원|
|store 전체|9|activate·members/accept는 가입 증명, provision은 고객 세션, connect·phone-link·profile은 매장 세션, logout은 해제, costs 두 곳은 application/organization/store-costs.ts의 접근 검사로 위임|
|storefront/catalog·line-requests|2|readStorefront 링크의 회사, 품목 요청은 회원 대조. 주문 본체 storefront는 H 밖으로 별도 토큰 검증|

합계 77.  공개 링크에서 파생한 회사는 관리 권한이 아니다.

## 관리자 전수 (app/api/admin 기준, #2419 별도)

19경로 중 R 12, G 5, E 2. companies PATCH는 POST로 위임한다. lib/auth.ts의 requireAdminSession도 getAdminSession 실패 시 null이다. #2419 별도 companies/feature-profile GET·POST는 각각 requireAdminSession 실패 시 401(P3), 본 표 집계 제외. 관리자 업무에서 인증 전 회사 조회나 P0/P1 우회가 확인된 사례 없음. R = requireAdminSession, G = getAdminSession 실패 시 401, E = 로그인·세션 종료 예외. P3은 정적 가드 확인으로 한정한다. test-orders는 guard 내부에서 검사하며 두 메서드 모두 checked를 거친다. leads/store-area-backfill은 본문 읽기 전 G, shared-place-diagnostic은 진단 실행 전 G. login은 인증 정보 검증, logout은 세션 해제만 수행한다.

|경로|메서드|가드|등급|
|---|---|---|---|
|.|GET|G|P3|
|accounts|GET, PATCH, POST|R|P3|
|billing|GET, PATCH|R|P3|
|companies|GET, POST, PATCH, DELETE|R|P3|
|companies/kind|POST|R|P3|
|distributor-industries|GET, POST|R|P3|
|industry-backfill|GET|R|P3|
|leads/semas-dry-run|GET|R|P3|
|leads/store-area-backfill|POST|G|P3|
|leads/store-area-profile|GET|G|P3|
|login|POST|E|P3|
|logout|POST|E|P3|
|shared-place-diagnostic|GET|G|P3|
|staff-accounts|POST|R|P3|
|staff-invitations|POST, PATCH, DELETE|R|P3|
|store-connections|GET, POST|R|P3|
|stores/status|POST|R|P3|
|system|GET|G|P3|
|test-orders|GET, POST|R|P3|

