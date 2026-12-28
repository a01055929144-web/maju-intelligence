# CX-S10 기준 회사 OFF와 신규 회사 미상속 대조

main 812e8ee1 · #2435 lib/feature-profiles.ts의 expandFeatureProfiles 기준. 운영 기준 회사의 현재 OFF 목록은 미확정이다. 배포 설정 이름 목록이 일부만 반환됐고 이름의 존재로 기준 회사 포함 여부를 판단할 수 없다. 원문 복호화나 운영 DB 접근은 하지 않았다. 아래 145행은 전수 후보이며 현재 OFF가 확정된 행으로 읽지 않는다.

## 판정 방법

- 표의 이름에 _COMPANY_IDS를 붙인다. 기준 회사가 유효하고 원래 목록에 포함되며 신규 회사가 해당 묶음을 선택한 경우만 추가된다. 기준 OFF이면 해당 묶음을 선택해도 추가되지 않는다. 직접 등록은 덮어쓰지 않는다. 미상속과 실제 기능 OFF는 다르다.
- STANDARD 130개(영업 31·가격 47·매장 39·배송 11·관리 2)는 전체 또는 개별 묶음 선택이 필요하다. 돈 8개는 별도 MONEY와 대표 승인까지 필요하다. excluded 7개는 기준 ON이어도 직접 지정만 가능하다. DB 스냅샷의 기준이 환경 기준보다 우선하며 묶음은 합집합이다.
- ‘켜야 함’은 해당 업무를 계약한 경우에만 개시 전 점검할 후보이다. 실험은 합성 검증 후 결정하고 회사 전용은 개별 승인한다. FEATURE_LEAD_BULK_ENRICHMENT는 sales에 속한다. 개별 시험 권고와 실제 묶음 상속을 구별한다. 기준에서 켜면 STANDARD·sales로도 전달된다.
- 관제에 필요한 최소 증거는 동일 배포의 유효 기준에 대한 기능명별 포함 여부와 대상 묶음 선택 여부, 직접 예외 유무의 비식별 판정이다. 기준 false인 일반·돈 행만 기준 OFF 누락으로 집계하고 제외·묶음 미선택·직접 등록은 각각 분리한다. 기준 미지정 시 전체 확장 중단이다.

|기능|묶음|기준 OFF 시 신규사 경로|권고|
|---|---|---|---|
|BUSINESS_DOCUMENT_CANCELLATION|money|별도 승인 후 직접 또는 기준 ON+MONEY|회사 전용|
|CUSTOMER_MANUAL_COORDINATE_ENABLED|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|DOCUMENT_SHARE_BRANDING|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|ERP_FILE_INGEST|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|ERP_ORDER_DOCUMENTS|money|별도 승인 후 직접 또는 기준 ON+MONEY|회사 전용|
|FEATURE_ACCOUNT_LOGIN_V2|excluded|항상 직접만|실험|
|FEATURE_ADMIN_DISTRIBUTOR_INDUSTRIES|excluded|항상 직접만|회사 전용|
|FEATURE_ADMIN_STORE_CONNECTION|admin|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_ADMIN_STORE_MANAGEMENT|admin|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_ADMIN_TEST_ORDER_DELETE|excluded|항상 직접만|실험|
|FEATURE_CATALOG_PRICE_VISIBILITY|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_COMMON_CATEGORY_MAPPING|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_COMPANY_DOCUMENTS|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_COMPANY_FIELD_DEFINITIONS|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_COMPANY_LINK_UNIFY|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_COMPANY_LOGO|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_COMPANY_MOBILE_V1|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_COMPANY_RECONTACT_RULES|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_COMPANY_SALES_LINK|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_CUSTOMER_FIXED_ITEMS|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_CUSTOMER_ITEMS_IMPORT|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_CUSTOMER_LEAD_LINK|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_CUSTOMER_ORDER_DELIVERY_STATUS|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_DELIVERY_OPS_ONE_PAGE|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_DELIVERY_ORDER_PHOTOS|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_DELIVERY_ROUTE_IMPORT|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_DISTRIBUTOR_SALES|excluded|항상 직접만|회사 전용|
|FEATURE_DOCUMENT_ORDER_FOOTER|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_DOCUMENT_QR_DISPLAY|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_DRIVER_RECEIPT_WORKFLOW|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_DRIVER_RUN_EXPERIENCE|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_DRIVER_SALES_STOPS|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_ERP_ORDER_DOCUMENTS|money|별도 승인 후 직접 또는 기준 ON+MONEY|회사 전용|
|FEATURE_FIELD_CONTACT_V1|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_FIELD_RECORDS|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_FIRST_ORDER_V2|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_IMPORT_ROW_EDITOR|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_LANDING_V1|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_LEAD_BULK_ENRICHMENT|sales|직접 또는 기준 ON+해당 묶음|실험|
|FEATURE_LEAD_CONTACT_PHONES|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_LEAD_FAVORITES|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_LEAD_KAKAO_INDUSTRY|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_LEAD_LINK_REVIEWS|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_LEAD_NEW_STORE_PRIORITY|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_LEAD_SEMAS_ENRICH|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_LEAD_VISIT_MATERIALS|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_LEAD_VISIT_NEEDED_PRIORITY|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_MARGIN_TEMPLATES|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_MOBILE_SALES_PHOTO_REQUIRED|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_MOBILE_SHELL_V2|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_NEW_STORE_CUSTOMER_REVIEW|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_NEW_STORE_REVIEW_V2|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_ORDER_LINE_REQUESTS|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_ORDER_LIST_EXPORT|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_ORDER_LIVE_UPDATES|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_ORDER_QUANTITY_STEPPER|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_ORDER_RECEIPT_DRAFT|money|별도 승인 후 직접 또는 기준 ON+MONEY|회사 전용|
|FEATURE_ORDER_WEB_PUSH|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PARTNER_CONTACTS_V2|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PARTNER_PAYMENTS|money|별도 승인 후 직접 또는 기준 ON+MONEY|회사 전용|
|FEATURE_PARTNER_PAYMENT_ALLOCATION|money|별도 승인 후 직접 또는 기준 ON+MONEY|회사 전용|
|FEATURE_PARTNER_REGISTRATION|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PREOPENING|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PRICE_EXPLANATION|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PRICING|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PRODUCT_CATEGORIES|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PRODUCT_IMPORT_AUDIT_V2|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PRODUCT_IMPORT_TARGETS|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PRODUCT_INVENTORY_HISTORY|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PRODUCT_MASTER_IMPORT|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PRODUCT_ORDER_CUTOFF|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PRODUCT_SOLD_OUT|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PROMOTION_AUDIENCE|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PUBLIC_DOCUMENT_ORDER_GUIDANCE|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PUBLIC_DOCUMENT_SHOPPING|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PURCHASE_COST_BATCH|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PURCHASE_COST_DATE_V2|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PURCHASE_HISTORY_ONLY_DEFAULT|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PURCHASE_IMPORT_CHECKLIST_V2|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PURCHASE_IMPORT_RECOVERY|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_PURCHASE_UPLOAD_ALERT|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_ROUTE_SALES_STOPS|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STAGE_D_ORDER_COMPLETION|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STAGE_D_ORDER_IDS|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_ACCESS_PASSWORD_READ|excluded|항상 직접만|회사 전용|
|FEATURE_STORE_AUTO_ORDER|excluded|항상 직접만|실험|
|FEATURE_STORE_BUSINESS_IDENTITY|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_CATALOG_LINK|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_COSTS|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_CUSTOMER_STAFF_INVITES|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_FIXED_ORDER_BOARD|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_GRADES|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_HOME_V2|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_INQUIRY|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_LINE_REQUESTS|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_MEMBER_ADDRESS|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_MEMBER_SESSION|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_MOBILE_COMMON|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_MOBILE_ORDER_PAGES|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_ONE_ORDER_PER_DAY|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_ORDERING|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_ORDER_ADDRESS_VERIFICATION|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_ORDER_BUNDLES|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_ORDER_HISTORY|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_ORDER_HISTORY_V2|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_ORDER_RECIPES|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PAYMENT_STATUS|money|별도 승인 후 직접 또는 기준 ON+MONEY|회사 전용|
|FEATURE_STORE_PHONE_LINK|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PORTAL_SOURCE_DOCUMENTS|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PRICE_SEARCH|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PRICE_VISIBILITY|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PROFILE_CHANGE_NOTIFICATIONS|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PROFILE_DELIVERY|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PROFILE_INVITATIONS|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PROFILE_SETTINGS|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PUBLIC_OWNER_BASE_ADDRESS|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PUBLIC_OWNER_DELIVERY|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_PUBLIC_OWNER_ONBOARDING|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_RECEIVED_DOCUMENTS_HOME|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_RECEIVED_ORDER_HOME|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_RELATION_HOME|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_SETTLEMENT_ACCOUNT|money|별도 승인 후 직접 또는 기준 ON+MONEY|회사 전용|
|FEATURE_STORE_SHARED_CART|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_SIGNUP_LEAD_V2|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|FEATURE_STORE_SIGNUP_LINK|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|HOLD_MODULES_ENABLED|excluded|항상 직접만|회사 전용|
|INDUSTRY_BASKETS|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|LEAD_DOCUMENT_SHARING|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|LEAD_WORKSPACE_V2_ENABLED|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|ORDER_FULFILLMENT|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|PRICING_DOCUMENT_EXTENSION|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|PRICING_DOCUMENT_FOOTER_FORMAT|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|PRICING_DOCUMENT_OFFLINE_FLYER|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|PRICING_DOCUMENT_VAT|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|PURCHASE_RECEIPT_CORRECTIONS|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|QUOTE_ACCEPTANCE|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|SALES_AREA_DELIVERY_SYNC_ENABLED|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|SHORT_SHARE_LINKS|pricing|직접 또는 기준 ON+해당 묶음|켜야 함|
|STORE_LINK_DETAIL|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|STORE_ORDER_CUTOFF_GUIDANCE|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|STORE_ORDER_DELIVERY|delivery|직접 또는 기준 ON+해당 묶음|켜야 함|
|STORE_ORDER_DETAIL|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|STORE_PROMOTION_AVAILABILITY|store|직접 또는 기준 ON+해당 묶음|켜야 함|
|STORE_SIGNUP_INCOMPLETE_REVIEW|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
|STRUCTURED_FIELD_RECORDS_ENABLED|sales|직접 또는 기준 ON+해당 묶음|켜야 함|
