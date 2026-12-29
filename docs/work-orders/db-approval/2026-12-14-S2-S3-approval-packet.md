# S2 회사 영업 링크 · S3 카탈로그 단가 숨김 — 운영 DB 승인 묶음 (2026-12-14)

작성: 관제탑(Claude, Claude Code 몫 대행) · 기준 main `1948f1e` 이후 · 근거: `docs/dispatch/2026-12-13-sales-allhands.md` S2·S3
상태: **승인 대기.** 아래 승인 문구를 받기 전에는 운영 DB `fcmdvveqmcgtioelzqun`에 아무것도 적용하지 않는다.

## 0. 승인 문구(대표가 그대로 보내면 됨)

1. `fcmdvveqmcgtioelzqun 운영 DB에 20261213-company-sales-link.sql 적용 승인`
2. `fcmdvveqmcgtioelzqun 운영 DB에 2026-12-13-S3-catalog-price-visibility.sql 적용 승인`

두 건은 서로 독립. 하나만 승인해도 된다. 적용은 승인 문구를 받은 쪽(관제탑 또는 00)이 **한 건씩 한 트랜잭션**으로 한다.

## 1. 대상 파일

| 순서 | 파일(main) | 무엇 | up sha256 | down |
| --- | --- | --- | --- | --- |
| 1 | `docs/sql-drafts/20261213-company-sales-link.sql` (#2078) | `companies.public_signup_needs_review`(기본 false) + 공개 링크 가입 매장을 `needs_review`로 시작시키는 BEFORE INSERT 트리거 | `3c4323cce71e692a5764d0e0112530272eec0c5f7d5b56011e50ecac3d5448fe` | `20261213-company-sales-link.down.sql` (`7c880ef7…22ff`) |
| 2 | `docs/sql-drafts/2026-12-13-S3-catalog-price-visibility.sql` (#2076) | `margin_templates.hide_prices`(기본 false) + `catalog_price_visible_v1(company, customer)` 읽기 함수 | `cb6d6a506928c7f9ddb6b14f9ff7f2350fb813480f6a66eea82685a65cc3efb8` | `2026-12-13-S3-catalog-price-visibility.down.sql` (`99ab17cd…756`) — 숨김 카탈로그가 하나라도 있으면 거부 |

## 2. 운영 읽기 사전 점검 (12/14 00:5x KST, 읽기만)

| 항목 | 결과 | 판단 |
| --- | --- | --- |
| `store_accounts.customer_review_status` (S2 전제, CX-13) | 있음 | ✅ |
| `store_owner_activation_requests.public_idempotency_key` (S2 트리거가 읽음) | 있음 | ✅ |
| `store_accounts` BEFORE INSERT 사용자 트리거 | 없음 → 새 트리거와 순서 충돌 없음 | ✅ |
| `store_accounts.customer_review_status` 분포 | confirmed 1 | 기존 행 변화 없음(INSERT에만 동작) |
| `companies.public_signup_needs_review` | 없음 = 미적용 | ✅ |
| `margin_templates`·`normalized_customers.margin_template_id` (S3 전제) | 있음, 템플릿 2행 | ✅ |
| `margin_templates.hide_prices` | 없음 = 미적용 | ✅ |
| PostgREST 스키마 자동 재적재(`pgrst_ddl_watch`) | 있음 | S2 파일에 `notify pgrst` 없어도 새 칸 읽기 반영 |

## 3. 시험

| 파일 | 시험 | 결과 |
| --- | --- | --- |
| S2 | `tests/sql/company-sales-link.pg17.test.sql` — CI `Company sales link PG17` | #2078 head에서 **통과**(PG17) |
| S3 | `docs/sql-drafts/2026-12-13-S3-catalog-price-visibility.pg17.test.sql` (up→함수 판단 3경우→권한→down→down 뒤 함수 없음) | 로컬 PG16 **통과**. PG17 CI가 없었음 → 이 PR에서 `s3-catalog-price-visibility-pg17.yml` 추가, 이 PR CI에서 PG17 통과 확인 |

## 4. 적용 방법(승인 뒤)

- 적용 본문 = main 원본 그대로 + `commit;` 직전에 감사 1줄. 원본과 감사 줄 외 차이 없음을 diff로 확인.
- 감사 줄(회사 데이터·개인정보 없음):

```sql
insert into public.admin_audit_logs(id, action, target_type, metadata, created_at)
values (gen_random_uuid(), 'db_migration_applied', 'migration',
        jsonb_build_object('file','<파일명>','sha256','<up sha256>','approval','<승인 문구 시각>','applied_by','관제탑'), now());
```

- Supabase `apply_migration` 이름: `s2_company_sales_link_approved_20261214`, `s3_catalog_price_visibility_approved_20261214`.
- 06:00~07:30 KST 적용 금지.

## 5. 적용 뒤 읽기 검증

```sql
-- S2
select count(*) from information_schema.columns where table_name='companies' and column_name='public_signup_needs_review';            -- 1
select count(*) from public.companies where public_signup_needs_review;                                                              -- 0 (아직 아무 회사도 켜지 않음)
select tgname from pg_trigger where tgrelid='public.store_accounts'::regclass and tgname='store_account_public_signup_review';       -- 1행
select has_function_privilege('anon','public.store_account_public_signup_review_v1()','execute');                                    -- false
-- S3
select count(*) from public.margin_templates where hide_prices;                                                                      -- 0
select has_function_privilege('anon','public.catalog_price_visible_v1(uuid,uuid)','execute'),
       has_function_privilege('authenticated','public.catalog_price_visible_v1(uuid,uuid)','execute');                               -- false,false
-- 공통
select action, metadata->>'file' from public.admin_audit_logs where action='db_migration_applied' order by created_at desc limit 2;
```

결과는 `docs/work-orders/db-approval/2026-12-14-S2-S3-applied.md`에 기록(이 문서 형식, 승인 문구·시각·sha·검증 결과).

## 6. 영향

- 적용만으로는 **화면·데이터 변화 없음**: S2 칸 기본 false, S3 칸 기본 false. 매장·주문·가격 그대로.
- 위험 조합(반드시 피함):
  - **S3 SQL 적용 전에 `CATALOG_PRICE_VISIBILITY_ENABLED`를 켜면** `hide_prices`를 못 읽어 "숨김"으로 판단 → 카탈로그로 만든 모든 공개 단가표의 단가가 사라짐(#2087 fail-closed 규칙).
  - **S2 `public_signup_needs_review=true`인데 `NEW_STORE_CUSTOMER_REVIEW`가 꺼져 있으면** 가입 매장을 승인할 화면이 없음.

## 7. 되돌리기

- S2: 먼저 `COMPANY_SALES_LINK` 끄기 → `20261213-company-sales-link.down.sql`. 이미 `needs_review`인 매장은 그대로 남고 승인 가능.
- S3: 먼저 `CATALOG_PRICE_VISIBILITY_ENABLED` 끄기 → 숨김 카탈로그를 모두 해제 → `…S3-catalog-price-visibility.down.sql`(숨김이 남아 있으면 스스로 거부).

---

# 기능 켜는 순서표 — 대표 회사만(제이에스리테일)

플래그는 Vercel Production 환경변수. 회사 allowlist는 `FEATURE_<기능>_COMPANY_IDS`(쉼표 구분). **값(회사 ID 등)은 문서·채팅에 쓰지 않는다.** 바꾼 뒤 다음 배포부터 반영(재배포 필요).

## A. S2 회사 영업 링크

| 순서 | 할 일 | 확인 |
| --- | --- | --- |
| A0 | 위 S2 SQL 적용·검증 | 5절 S2 쿼리 |
| A1 | 이미 켜져 있어야 하는 것(이름만 확인): `LEAD_DOCUMENT_SHARING_ENABLED`+`LEAD_DOCUMENT_SHARING_COMPANY_IDS`, `PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED`, `STORE_PUBLIC_OWNER_ONBOARDING_ENABLED`+`FEATURE_STORE_PUBLIC_OWNER_ONBOARDING_COMPANY_IDS`, `STORE_MEMBER_SESSION_ENABLED`, 매장 주문(`STORE_ORDERING`) | 공개 단가표 링크 → "카카오 점주 가입" 버튼 보임 |
| A2 | `FEATURE_NEW_STORE_CUSTOMER_REVIEW_COMPANY_IDS`, `FEATURE_NEW_STORE_REVIEW_V2_COMPANY_IDS`에 대표 회사 | 거래처 › 새 매장 확인(`/partners/new-stores`) 화면 열림 |
| A3 | `FEATURE_COMPANY_LINK_UNIFY_COMPANY_IDS`에 대표 회사, 링크 관리(`/revenue/pricing/links`)에서 **회사 링크 문서** 지정 | 회사 링크 1개 보임 |
| A4 | DB: 대표 회사만 `public_signup_needs_review = true` (승인 범위 안 데이터 변경 1행 — 승인 문구에 포함하거나 별도 승인) | `select count(*) from companies where public_signup_needs_review` = 1 |
| A5 | `FEATURE_COMPANY_SALES_LINK_COMPANY_IDS`에 대표 회사 → 재배포 | 링크 관리에 "회사 영업 링크 + QR" 카드, `/s/co-…` 열림 |
| A6 | 시험 매장 1곳으로 가입 | 새 매장 확인 목록에 "승인 대기" → 승인·단가표 지정 → 주문 가능 |

## B. S3 카탈로그 단가 숨김

| 순서 | 할 일 | 확인 |
| --- | --- | --- |
| B0 | 위 S3 SQL 적용·검증 **(B1보다 반드시 먼저)** | 5절 S3 쿼리 |
| B1 | `CATALOG_PRICE_VISIBILITY_ENABLED=true` + `FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS`에 대표 회사 → 재배포 | 카탈로그(마진 템플릿) 편집에 "단가 숨김" 칸 |
| B2 | 단가를 숨길 카탈로그 1개에 "단가 숨김" 체크 → 그 카탈로그로 단가표 게시 | 그 단가표 공개 링크/영업 링크에서 단가 대신 "단가 문의", 가입 버튼은 보임 |
| B3 | 숨기지 않은 카탈로그 단가표는 그대로인지 | 단가 보임 |
| 남은 것 | 로그인한 매장 화면(주문·전체 상품)에서의 숨김은 07방 [S3-07] 병합 뒤 | — |

## C. 이미 운영 DB에 있는 것(플래그만)

| 기능 | 플래그 | 비고 |
| --- | --- | --- |
| S4 고객사 고정 품목 탭 | `FEATURE_CUSTOMER_FIXED_ITEMS_COMPANY_IDS` | SQL 12/13 22:55 적용됨(`customer_fixed_items`). 승인 기록 보완: `2026-12-14-record-gaps.md` |
| S1 매입가 미업로드 알림 | `FEATURE_PURCHASE_UPLOAD_ALERT_COMPANY_IDS` | DB 없음 |
| 매장 고정 발주판(07) | `STORE_FIXED_ORDER_BOARD_ENABLED`+`FEATURE_STORE_FIXED_ORDER_BOARD_COMPANY_IDS` | 12/5 적용됨 |

## D. 하지 않는 것

- 대표 회사 외 회사에 켜기(대표 승인 필요) · 돈이 오가는 기능 켜기 · 단체 문자/카톡 발송.
