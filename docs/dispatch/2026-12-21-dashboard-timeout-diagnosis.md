# 2026-12-21 진단 — 운영 10초 시간 초과(`/dashboard` 등)

관제탑 진단(읽기 조회만, 운영 변경 없음). 구현은 코덱스가 맡는다(대표 12/21 결정).

## Summary
- Vercel 운영 오류는 지난 24시간 동안 한 종류뿐이다: **"Task timed out after 10 seconds" 18건, 사용자 2명.**
- 마지막 발생은 12/21 14:52 KST, `GET /dashboard`.
- 같은 오류가 난 경로:
  - `/dashboard`, `/dashboard.rsc`
  - `/api/customer/me`, `/api/customer/history-status`, `/api/customer/territories`, `/api/customer/order-notification-count`
  - `/api/customers`, `/api/customers/sales-summary`, `/api/customers/fixed-items`
  - `/api/leads/sales-route-plan`, `/api/storefront/catalog`
- 가벼운 경로(`/api/customer/me`)까지 같이 넘어지는 것으로 보아, 원인은 **DB가 무거운 조회로 바쁠 때 다른 요청이 같이 밀리는 것**으로 본다.

## Findings
| # | 무엇 | 근거 | Severity |
| --- | --- | --- | --- |
| F1 | 홈(`/dashboard`)이 열릴 때마다 리드 **3,000건을 모든 칸(`select=*`)으로** 받는다. 쓰는 칸은 약 10개다. | `app/dashboard/page.tsx` 80~89줄 `listPermitLeads(companyId, { excludeExcluded: true, limit: 3000 })`. `lib/store.ts` `listPermitLeads`는 `business_permit_leads?select=*`이고, 이어서 count 조회 1번이 더 붙는다. 표는 30,741행, 66MB다. `buildSalesHomeSummary`가 쓰는 칸: id, businessName, status, scoreTotal, createdAt, leadPeriod, phone, matchedCustomerId, isActive, businessHourIntervals. | P1 |
| F2 | 같은 화면이 영업 기록도 **5,000건**을 받고, 그 리드 정보를 한 번 더 조회한다. | `listSalesContactLedger(companyId, 5000)`(`lib/store.ts` 8734줄~) | P2 |
| F3 | DB에서 가장 느린 문장은 리드 보강 대상 함수 **`list_leads_due_for_enrichment`**다. 평균 3.3초, 최대 7.4초, 122회 호출. 백그라운드 작업이 도는 동안 같은 표를 쓰는 화면이 밀린다. | `pg_stat_statements` 1위 | P2 |
| F4 | `business_permit_leads` 전체 칸 조회가 평균 0.6~1.7초, 최대 7.7초로 여러 개 상위권에 있다. 리드·지도·영업 코스 화면 쪽이다. | `pg_stat_statements` 2~10위 | P2 |
| F5 | Vercel 요금제 응답에 **hobby**로 나온다. 함수 시간 10초 제한이고, 런타임 로그는 1시간만 남아 사후 분석이 어렵다. | Vercel 로그 API 응답 "The hobby plan does not retain runtime logs…" | 결정 필요 |

## Root Cause
홈 한 번 열 때 리드 3,000행 전체 칸(수 MB)과 영업 기록 5,000행을 받는다. 이 조회에 걸리는 시간이 보강 작업(F3) 같은 무거운 조회와 겹치면 10초 제한을 넘는다. 무거운 조회가 DB를 붙잡는 동안 같은 시각의 가벼운 API도 같이 시간 초과가 난다.

## Recommended Fix (코덱스 작업 — 한 PR씩)
1. **CX-P1 홈 리드 조회 가볍게 (P1, 먼저)**
   - Owner Domain: analytics(홈 요약). Related: lead.
   - Files: `lib/store.ts`(새 함수 1개만 추가, 기존 `listPermitLeads`는 건드리지 않음), `app/dashboard/page.tsx`, `application/analytics/sales-home-summary.ts`(타입만).
   - 할 일: `listPermitLeadsForHomeSummary(companyId)`를 추가한다. 위 10칸만 `select=id,business_name,status,score_total,created_at,lead_period,phone,matched_customer_id,is_active,business_hour_intervals`로 받고(실제 칸 이름은 확인), count 조회는 하지 않는다. `buildSalesHomeSummary`에 넘기는 모양은 그대로 둔다.
   - Preserve: 홈 숫자(신규·관심 높음·다시 연락 등)가 전과 같아야 한다. 같은 입력으로 바꾸기 전과 후 요약이 같다는 단위 테스트를 둔다.
   - 기대: 받는 양이 수 MB에서 수백 KB로 준다.
2. **CX-P2 영업 기록 범위 줄이기 (P2)**: 홈에서 쓰는 것은 최근 연락과 오늘까지의 후속일이다. 5,000건 대신 최근 90일 + 후속일이 있는 건으로 줄이고, 필요한 칸만 받는다.
3. **CX-P3 보강 함수 확인 (P2, DB 관련 — 관제탑과 함께)**: `list_leads_due_for_enrichment` 실행 계획(EXPLAIN)을 PG17 합성 데이터로 재현해 인덱스 후보를 낸다. 운영 DB 변경은 초안·down·PG17 → 대표 승인 → 관제탑 적용 순서다.
4. **요금제 (대표 결정)**: 10초 제한과 로그 1시간 보관이 계속 문제면 Vercel Pro 전환을 검토한다. 이것은 코드와 별개다.

## Verification
- 배포 뒤 24시간 동안 Vercel 운영 오류에서 `Task timed out` 건수를 18건과 비교한다.
- `/dashboard` 응답 시간은 서버 로그의 `timing.log("/dashboard")` `db_home_parallel_total`로 본다.
- `pg_stat_statements`에서 `business_permit_leads?select=*` 호출 수가 주는지 확인한다.
