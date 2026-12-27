# CX-L4 대표 회사 첫 주문 확인표와 담기 모드 활성화 요청

- 기준: main `555a9322d584aa30624de3c2dd9ba1bde38a6e96`, [R3 L4](../dispatch/2026-12-27-r3-codex-next.md). 이 문서는 **확인표·요청서**이며 운영 완료 보고가 아니다.
- 담당: 실제 카카오 인증·문의·첫 주문은 대표, 운영 환경/배포·권한 있는 DB 읽기는 관제, 합성 증거 정리는 09. 09는 실제 인증·전화 입력·주문·SQL·설정 변경을 실행하지 않았다.
- R3 인계상 문의·가입 v2는 대표 회사만 활성화됐다. [운영 SQL 3건 적용 기록](../work-orders/db-approval/2026-12-27-inquiries-signup-lead-customer-link-applied.md)은 재사용하며 **재실행하지 않는다**. 적용 기록의 과거 ‘대기’ 문구보다 R3 최신 인계가 우선한다. 이번에 운영 값을 재조회하지 않았다.
- 실제 번호·상호·주소·계정·문서/주문 ID·원문 링크 토큰은 이 문서나 공개 CI에 기록하지 않는다. 아래 매개변수는 승인된 회사/매장 범위에서 관제가 비공개로 바인딩한다.

## 1. 대표가 순서대로 보는 화면

시작 전 대표가 동일 시험 매장·회사와 담당자를 확인한다. 과거 주문이 있으면 이미 ‘주문 중’일 수 있으므로 ‘첫 주문 전→주문 중’ 검증용으로 새 주문을 임의 생성하지 않는다. 카탈로그/가격·배송 가능일·후불 합의·중복 주문 유무와 외부 알림/배송 격리는 기존 S8 조건을 적용한다. 조건이 맞지 않으면 확인 화면에서 멈춘다.

| 단계 | 대표의 한 동작과 볼 화면 | 관제가 읽어 확인할 것 | 실패 시 볼 곳 / 중단 기준 |
|---|---|---|---|
| ① 공개 진입 | 기존 회사 공용 `/c/js`를 열어 회사·문서명·유효기간·품목 가격 확인 | Q1: 같은 회사의 지정 문서/발행본 존재. 정상 공개 응답의 shopping 제공 여부는 값 노출 없이 yes/no만 | 회수/만료/문서 없음은 정상 차단. `lib/pricing/document-share.ts`, `lib/pricing/public-document-order-feature.ts`. 새 링크/QR 발급 금지 |
| ② 문의 1회 | [번호 남기고 연락 받기]에서 동의 후 대표가 한 번만 제출. 완료 안내와 직원의 문의 목록/알림을 **각각** 확인 | Q2: 지정 문의 행 1건, `store_inquiry` 알림 1건 여부, 해당 리드 `qr_inquiry` 기록 여부 | `app/api/public/store-inquiries/route.ts`, `lib/store-inquiries.ts`. 400 동의/입력, 429 제한, 503 설정 미준비를 구분. 성공 201만으로 직원 수신 성공이라 판정하지 않음. 자동 재제출 금지 |
| ③ 카카오 가입 | 대표가 인증·매장 등록. 같은 회사/매장으로 돌아왔는지 확인 후 리드 상세 ‘카카오 가입 · 첫 주문 전’ 확인 | Q3: 활성 매장/점주, v2 결과, 연결 리드와 `store_signup` 기록. 복수 후보는 ‘연결 확인 필요’로 중단 | `lib/store/07-store-signup-link.ts`, `finalize_store_signup_v2`, `lib/store/07-store-signup-status.ts`. 가입 완료와 리드 연결 완료는 별도. 타사·충돌을 임의로 연결하지 않음 |
| ④ 첫 주문 | 같은 품목·수량·단가·지점·배송일·합계를 확인. 실제 제출은 **대표만 기존 승인 범위에서 1회**. 접수 뒤 매장 내역과 고객사 주문함의 동일 주문 확인 | Q4: 지정 주문 1건과 현재 상태/리비전, 해당 매장의 주문 존재 여부. 대표가 실행하기 전까지 실제 결과는 미확인 | `app/api/storefront/route.ts`, 기존 `/orders?orderId=…` 단건 진입(주소 원문 보고 금지). 중복/가격·지점 불일치면 중단. 09는 제출하지 않음 |
| ⑤ 반응 숫자 | 직원의 넣고 옴→문의→카카오 가입→첫 주문을 같은 기간/리드로 대조. 대표 회사의 CC-F7 성과 대시보드에서 확인 | Q5의 원천 기록과 `buildLeadDropFunnel`/L3 API 결과 비교. 조건을 만족하는 새 리드별 단계가 1씩이며 새로고침은 중복 증가하지 않음 | 숫자가 다르면 회사·KST 기간·완료 영업 방문·가입 전후 시각·중복 연결·취소 상태를 확인. 임의 보정 SQL 금지 |

### 직원 알림과 반응 숫자를 잘못 판정하지 않기

- 현행 `notifyStoreInquiryStaff`는 VAPID 설정이 없으면 알림 행 생성 전 반환한다. 문의 저장과 알림은 분리돼 있고 알림 오류도 문의 201을 취소하지 않는다. DB 알림 1건도 실제 기기 수신 증명은 아니다. 08의 기존 구독/권한 근거를 재사용하며 09가 새 푸시를 보내지 않는다.
- 문의가 유일한 리드에 매칭돼야 `qr_inquiry`가 남는다. 문의 행만 있고 0/복수 후보라면 문의 집계까지 자동으로 +1된다고 보장하지 않는다.
- 반응 집계는 같은 회사의 `sales/completed` 방문 이후 반응을 리드별로 한 번 센다. 가입 전 완료 방문이 없으면 ‘직접 가입’으로 분리한다. 기간 밖·다른 회사·중복 연결은 직원 실적으로 강제 합산하지 않는다. 최초 유효 주문은 `submitted/received/in_delivery/delivered`이며 가입 뒤·유일한 리드↔거래처 연결이어야 한다.
- 현행 가입 배지(`customersWithOrders`)는 상태 필터 없이 주문 존재로 `ordering`을 정한다. 따라서 과거 취소 주문만 있어도 배지와 유효 첫 주문 집계가 다를 수 있다. 이는 이번 **문서 범위에서 기록한 현행 차이**이며 제품 코드는 변경하지 않았다. 배지만으로 실제 판매/배송 성공을 판정하지 않는다.

## 2. 관제의 읽기 전용 확인 템플릿

아래는 **실행하지 않은** SQL 템플릿이다. `:company_id`, `:document_id`, `:version_id`, `:inquiry_id`, `:store_account_id`, `:customer_id`, `:lead_id`, `:order_id`, `:from_kst`, `:to_kst`는 권한 있는 도구의 비공개 매개변수다. 다른 회사 ID를 대입하지 않는다. 실제 값/행 원문은 문서에 붙이지 않고 count/status/yes-no만 회신한다. 각 확인은 읽기 전용 트랜잭션에서 실행 후 rollback한다. 환경변수·키 원문이나 전화 전용 GET은 조회하지 않는다.

```sql
begin read only;
-- Q1 지정 기존 발행본의 존재만. 문서 내용/공개 토큰은 출력하지 않음.
select count(*) as matching_publication
from public.pricing_document_versions
where company_id = :company_id and document_id = :document_id and id = :version_id;

-- Q2 문의 저장와 직원 알림은 별도 판정.
select count(*) as matching_inquiry, min(status) as status
from public.store_inquiries where company_id = :company_id and id = :inquiry_id;
select count(*) as matching_staff_notification
from public.company_notifications
where company_id = :company_id and notification_type = 'store_inquiry'
  and after_values->>'inquiry_id' = cast(:inquiry_id as text);
select count(*) as matching_inquiry_action
from public.lead_actions
where company_id = :company_id and lead_id = :lead_id and action_type = 'qr_inquiry'
  and created_at >= :from_kst and created_at < :to_kst;

-- Q3 같은 회사 매장/점주·가입 연결 결과. 이름/전화/주소/후보 ID를 출력하지 않음.
select count(*) as active_store
from public.store_accounts
where company_id = :company_id and id = :store_account_id and customer_id = :customer_id and status = 'active';
select count(*) as active_kakao_owners
from public.store_account_members m join public.app_users u on u.id = m.auth_user_id
where m.company_id = :company_id and m.store_account_id = :store_account_id
  and m.role = 'owner' and m.status = 'active' and u.status = 'active' and u.kakao_user_id is not null;
select result->>'match' as match_state, result->>'method' as method
from public.store_signup_lead_finalizations
where company_id = :company_id and store_account_id = :store_account_id;
select count(*) as signup_actions
from public.lead_actions
where company_id = :company_id and lead_id = :lead_id and action_type = 'store_signup';
select count(*) as matched_customer
from public.business_permit_leads
where company_id = :company_id and id = :lead_id and matched_customer_id = :customer_id and merged_into_lead_id is null;

-- Q4 동일 주문 대조. 금액·주소·명세·ID 원문은 출력하지 않음.
select count(*) as matching_order, min(status) as status, max(revision) as revision
from public.store_orders
where company_id = :company_id and customer_id = :customer_id and store_account_id = :store_account_id and id = :order_id;
select count(*) as all_orders, count(*) filter (where status in ('submitted','received','in_delivery','delivered')) as valid_orders
from public.store_orders where company_id = :company_id and customer_id = :customer_id;

-- Q5 한 리드의 집계 전제만 확인. L3 집계 API의 대체가 아님.
select count(*) as completed_sales_stops
from public.delivery_route_stops
where company_id = :company_id and lead_id = :lead_id and stop_type = 'sales' and status = 'completed'
  and completed_at >= :from_kst and completed_at < :to_kst;
select action_type, count(*) as rows
from public.lead_actions
where company_id = :company_id and lead_id = :lead_id and action_type in ('qr_inquiry','store_signup')
  and created_at >= :from_kst and created_at < :to_kst group by action_type;
rollback;
```

SQL 행 수는 화면 건수 대조용이며 Q5 단순 count를 실적 합계로 쓰지 않는다. 중복 제거·과거 방문·최초 유효 주문은 [既存集計](../../application/analytics/drop-funnel.ts)를 쓰고 L3 API `GET /api/analytics/drop-funnel?from=YYYY-MM-DD&to=YYYY-MM-DD`(최대92일)의 현행 계약에 맞춘다. 직원 이름은 driver_name_snapshot을 대조한다.

## 3. 담기 모드 대표 회사 활성화 요청서 — 아직 미실행

| 항목 | 요청과 제한 |
|---|---|
| 변경 항목 | `FEATURE_PUBLIC_DOCUMENT_SHOPPING_COMPANY_IDS`에 대표 회사 **한 곳만** 명시 추가. 현재 값/기존 허용 회사는 관제가 비공개로 먼저 확인·보존 |
| 기본 상태 | 신규 회사는 기본 OFF 유지. 전역 ON·전체 회사 wildcard·CART_BEFORE_LOGIN 동시 변경 없음 |
| 기대 효과 | 유효 공개 문서에서 가입 전 품목별 수량 담기·합계, 가입 복귀 후 저장 카트, 회원 주문 화면 진입. 문서 열기/담기는 접수가 아님 |
| 전제 | 공개 문서 주문/가입, STORE_ORDERING·매장 세션 등 `publicDocumentSignupEnabled`의 기존 모든 게이트가 별도로 충족돼야 함. shopping 한 값이 가입/주문/가격/만료 검증을 대신하지 않음 |
| 적용 담당 | 대표 승인 범위 확인 후 관제만 환경 변경·배포. **이 PR은 변경 요청일 뿐 활성화 승인이거나 실행 증거가 아님** |
| 성공 판정 | 390 화면에서 수량→복귀→동일 카트·단가·지점→주문 확인. 실제 카카오·등록·접수는 대표가 확인한 단계만 별도 기록 |
| 즉시 중단 | 품목/가격/매장/배송일 불일치, 가림/중복 접수, 타사 노출, 만료/회수 차단 우회 |
| 되돌리기 | 관제가 변경 직전 환경값으로 정확히 복원(이번에 추가한 회사만 제외하고 기존 허용은 보존) 후 정상 배포. 대표가 수량 담기 UI OFF와 기존 열람/가입·기존 링크 유지 확인. 주문·문의·리드·카트 데이터 삭제, SQL down, 링크 회수/재발급은 하지 않음 |

`CART_BEFORE_LOGIN`은 1차 지시서의 기능명이나 현행 app/components/lib/domains/application 코드에서 그 이름의 실제 게이트 사용처는 확인되지 않았다. 새 동명 설정을 만들거나 자동으로 함께 켜도록 요청하지 않는다. [현행 공개 담기 게이트](../../lib/pricing/public-document-order-feature.ts)의 회사 명시 목록만 요청한다. 기존 QR/링크·발행 버전·가격·주문 유효기간은 유지한다.

## 4. 390px 합성 증거 3장

실행 기준 main `555a9322`, viewport 390×740, 시스템 Chrome, 외부 요청 차단·운영 연결 환경값 비움. 기존 #2324 검증 경로를 임시 파일로 재사용한 **1건 PASS**이며 제품/공용 시험 파일은 PR에 포함하지 않는다. 공개 데이터·카카오/매장 세션·배송 저장/카트 응답은 전부 합성 interception이다. 실제 `/c/js` 라우팅·실인증·실제 매장 저장·실접수·리드/직원 알림·집계 성공의 증거가 아니다.

공통 단언: 합성 새우 1품목 × 수량3, 29,700원 → 89,100원, 모의 가입 복귀·새로고침 후 같은 수량, 주문 확인까지 합계 유지, 가로 넘침 없음, **주문 접수 PUT 0회**. 개발 서버의 검은 N은 Next 개발 도구 표시이며 제품 UI가 아니다.

1. 가입 전 수량 담기·합계: [원본](evidence/cx-l4-390/01-public-cart.png)

![390 합성 공개 품목·수량 담기](evidence/cx-l4-390/01-public-cart.png)

2. 모의 인증 복귀 후 같은 카트: [원본](evidence/cx-l4-390/02-returned-cart.png)

![390 합성 인증 복귀 장바구니](evidence/cx-l4-390/02-returned-cart.png)

3. 같은 품목/합계 주문 확인·제출 전 중단: [원본](evidence/cx-l4-390/03-order-confirmation.png)

![390 합성 주문 확인](evidence/cx-l4-390/03-order-confirmation.png)

| 파일 | SHA-256 |
|---|---|
| `01-public-cart.png` | `bf27c788447123e41470afdb79c51a1c8f0ea6aaf7ca8483584fdba4ece22a86` |
| `02-returned-cart.png` | `5b84f1344b494b993cdd022a16cf8ab07a6b58ca2b59e4d0685697d4552156f9` |
| `03-order-confirmation.png` | `16eae042fd85680f1737ff3b517aae403dbffe11fb73271adf2a34c9cc718d54` |

임시 실행 명령: `npx playwright test tests/e2e/cx-l4-captures.local.spec.ts --config=pw.local-pwa.config.ts --grep "CX-L4 docs captures" --reporter=line` → 1 passed (1.8m). 임시 실행 코드/설정은 로컬에만 보존하고 PR에는 문서와 합성 PNG 3개만 포함한다. 이전 #2324 5단계 합성 접수 1회·#2332 PG17 근거는 해당 PR의 고정 head 결과로 재사용하며 이 문서의 실제 운영 성공으로 합산하지 않는다.

## 5. 인계 시 채울 최소 결과

| 단계 | 현재 증거 | 실제 확인 담당/재개 조건 |
|---|---|---|
| 공개 담기·복귀·주문 확인 | 위 합성 1건/3장 PASS, 접수0 | 관제의 대표 회사 담기 설정·READY 인계 후 대표 실제 화면 |
| 문의·직원 수신 | 코드/SQL 적용 인계만 재사용, 이번 실제 미실행 | 대표 문의1회 + 권한 있는 직원의 문의/알림 각각 확인 |
| 가입→리드 연결·배지 | #2332 합성/PG17 및 R3 기존 가입1곳 처리 인계, 신규 실제 미실행 | 대표 카카오 인증·동일 지점 확인, 복수면 자동 연결 중지. L2 SQL 적용 완료, 다음 배포의 연결 확인 스위치와 CC-F10 화면 확인 후 선택 |
| 첫 주문→주문 중 | 과거 합성 근거만, 이번 실접수 없음 | 대표의 기존 승인된 단건 조건·중복/배송/알림 격리 확인 후 대표 실행 |
| 직원/날짜별 반응 | #2331 집계 계약 재사용, L3/CC-F7 대표 회사 반영, 실제 흐름 대기 | 같은 기간·리드로 관제가 읽기 대조 |

남은 결정은 **담기 모드 대표 회사 한 곳의 활성화/되돌리기 실행을 관제가 승인 범위 내 확정하는 것**이다. SQL 3건·이전 시험 승인을 다시 요청하지 않는다. 실제 첫 주문 전제 미충족이면 그 단계만 중단하며 기존 링크는 유지한다.
