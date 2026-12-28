# CX-R5 — T5 → T6 배송 리허설 연결표

## 범위

- 대상은 승인된 회사의 배송일 `2026-12-29`, 주문 `44a6a64f…`, 합계 `27,230원` 한 건이다.
- [#2391](https://github.com/a01055929144-web/maju-intelligence/pull/2391)의 T5 파일 대조가 먼저 통과해야 [#2390](https://github.com/a01055929144-web/maju-intelligence/pull/2390)의 T6 기사 리허설로 넘어간다.
- 이 문서는 두 관문의 연결 순서만 정한다. 기존 매칭 규칙, 기사 단말 기록 절차, 완료 SELECT는 각 선행 문서를 그대로 사용한다.
- 대표 승인 전에는 주문·코스·배정·기사 지정·사진·도착·완료를 변경하지 않는다.
- 실제 번호·주소·직원명·사진 경로·전체 UUID는 화면 캡처, 로그, PR에 남기지 않는다.

## T5 확인 → T6 기사 순서표

| 순서 | 관문 | 읽기 확인 | 승인 이후 수행할 화면 순서 | 중단 조건 |
|---:|---|---|---|---|
| 1 | T5 파일 대조 | 26곳, 이름 후보 13곳, 불일치 13곳의 집계와 보류 사유를 #2391 기준으로 확인 | 없음 | 실제 파일·거래처 목록 미도착, 복수 후보, 주소 없음 |
| 2 | T5 무저장 미리보기 | 불일치 13곳의 거래처 대조와 기사·호차 보류가 모두 해소됐는지 확인한다. 이 단계에는 정류장 행이 없어도 정상이다 | 없음 | 거래처 미확정, 기사·호차 보류, 저장 요청 발생 |
| 3 | 코스 확정 | 대표가 별도 승인한 뒤 관제탑이 확정 범위와 지정 기사·호차를 확인 | 코스 미리보기 → 승인 범위 확인 → 코스 확정 | 승인 없음, 중복 기사·호차, 주문·날짜 불일치 |
| 4 | T6 직전 | 코스 확정으로 생성된 대상 정류장 1건과 기사 배정 여부를 아래 SELECT로 확인 | 지정 기사 단말 준비 | 대상 정류장 0건 또는 2건 이상, 기사 미지정 |
| 5 | 기사 단말 진입 | 주문·날짜·회사 일치와 실행 전 `planned` 확인 | 지정 기사 로그인 → `/mobile/today` → 대상 정류장 한 건 확인 | 다른 주문·날짜·회사가 보임 |
| 6 | 도착·사진·완료 | 실행 전 도착·완료 시각이 비어 있는지 확인 | `사진 찍고 완료` 한 번 → 사진 한 장 선택 → 저장 결과 대기 | 오류, 중복 버튼 실행, 재시도 요구 |
| 7 | 사후 대조 | #2390의 도착·완료·사진·주문 완료 SELECT 실행 | 화면 추가 조작 없음 | 완료 이벤트 중복, 사진 0건, 시각 역전 |

T5가 통과하지 않으면 T6 화면을 열지 않는다. T6가 실패하면 운영 상태를 직접 보정하거나 같은 완료 요청을 반복하지 않고 관제탑에 상태·시각·건수만 보고한다.

## 회사·주문·날짜 매개변수 SELECT

승인된 비공개 SQL 환경에서만 `:company_id`, `:order_id`, `:route_date`를 넣는다. 결과 공유 시에는 UUID 앞 8자와 상태·건수·boolean만 남긴다.

```sql
-- 대표 승인 뒤 코스 확정 완료, T6 진입 직전: 대상 주문 정류장이 한 건인지 확인
select
  count(*) as stop_count,
  count(distinct s.driver_member_id) as assigned_driver_count,
  count(*) filter (where s.status = 'planned') as planned_count,
  count(*) filter (where s.arrived_at is not null) as arrived_count,
  count(*) filter (where s.completed_at is not null) as completed_count
from public.delivery_route_stops s
where s.company_id = :'company_id'::uuid
  and s.order_id = :'order_id'::uuid
  and s.route_date = :'route_date'::date;
```

```sql
-- 비식별 단건 확인: 원문 매장·기사 정보는 조회하지 않는다
select
  left(s.id::text, 8) as stop_ref,
  s.route_date,
  s.stop_order,
  s.status,
  (s.driver_member_id is not null) as driver_assigned,
  (s.arrived_at is not null) as arrived_recorded,
  (s.completed_at is not null) as completed_recorded
from public.delivery_route_stops s
where s.company_id = :'company_id'::uuid
  and s.order_id = :'order_id'::uuid
  and s.route_date = :'route_date'::date;
```

## 진입 판정

T6 진입 조건은 `stop_count=1`, `assigned_driver_count=1`, `planned_count=1`, `arrived_count=0`, `completed_count=0`이다. 조건이 하나라도 다르면 화면 조작 없이 중단한다. 조건 충족 뒤에도 실제 수행은 대표의 별도 승인 이후이며, 사후 판정은 #2390의 기준을 재사용한다.
