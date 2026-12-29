# CX-Q4 — 12/29 T6 기사 배송 리허설 계획

## 범위와 금지

- 대상은 승인된 회사의 배송일 `2026-12-29`, 주문 `44a6a64f…` 한 건이다.
- 이 문서는 실행 계획과 읽기 전용 확인 쿼리만 제공한다.
- **대표가 코스 배정을 명시 승인하기 전에는 코스 배정, 기사 지정, 도착, 사진 업로드, 배송 완료를 실행하지 않는다.**
- 실제 전화번호·주소·연락처·사진 경로·전체 UUID는 화면, 로그, PR에 남기지 않는다.
- 운영 실패를 고치려고 상태를 직접 수정하거나 같은 완료 요청을 반복하지 않는다.

## 승인 뒤 단말 기록 순서

1. 관제탑이 대상 주문·회사·배송일이 모두 일치하고 주문이 아직 배송 완료되지 않았음을 확인한다.
2. 관제탑이 코스를 확정하고 지정 기사 및 호차를 연결한 뒤, 정류장이 정확히 한 건인지 읽기로 확인한다.
3. 지정 기사 계정으로 `/mobile/today`에 들어가 본인에게 배정된 대상 정류장 한 건만 확인한다.
4. 기사가 현장에서 `사진 찍고 완료`를 한 번 누른다. 이 동작은 도착 기록을 먼저 남기고 사진 선택 뒤 완료를 남긴다.
5. 사진 한 장을 촬영·선택하고 저장 결과가 나올 때까지 기다린다. 오류가 나면 재시도하지 않고 화면 상태와 시각만 관제탑에 보고한다.
6. 관제탑이 아래 SELECT로 `arrived_at → completed_at`, 사진 연결, 주문 완료 이벤트를 순서대로 대조한다.

## 읽기 전용 확인 SELECT

실행자는 승인된 비공개 SQL 환경에서 아래 변수에 전체 값을 넣는다. 결과 공유 시에는 UUID 앞 8자, 시각, 상태, 건수와 boolean만 남긴다.

```sql
-- 필수 입력: :company_id, :order_id, :driver_member_id
-- 1) 배정 직후: 대상 정류장 1건, 지정 기사, planned 상태
select
  left(s.id::text, 8) as stop_ref,
  s.route_date,
  s.stop_order,
  s.status,
  (s.driver_member_id = :'driver_member_id'::uuid) as assigned_to_expected_driver,
  (s.arrived_at is not null) as has_arrived_at,
  (s.completed_at is not null) as has_completed_at
from public.delivery_route_stops s
where s.company_id = :'company_id'::uuid
  and s.order_id = :'order_id'::uuid
  and s.route_date = date '2026-12-29';
```

```sql
-- 2) 기사 동작 뒤: 도착이 완료보다 늦지 않고, 완료 상태가 한 번만 남았는지 확인
select
  count(*) as stop_count,
  count(*) filter (where s.status = 'completed') as completed_stop_count,
  bool_and(s.arrived_at is not null) as arrived_recorded,
  bool_and(s.completed_at is not null) as completed_recorded,
  bool_and(s.completed_at >= s.arrived_at) as timestamp_order_valid
from public.delivery_route_stops s
where s.company_id = :'company_id'::uuid
  and s.order_id = :'order_id'::uuid
  and s.route_date = date '2026-12-29';
```

```sql
-- 3) 주문 완료 이벤트와 증빙 연결: 원문·경로 없이 건수만 확인
select
  count(distinct co.completion_event_id) as completion_event_count,
  count(distinct ca.attachment_id) as proof_attachment_count,
  bool_and(c.completed_at >= s.arrived_at) as completion_after_arrival
from public.store_order_delivery_completion_orders_09 co
join public.store_order_delivery_completions_09 c
  on c.company_id = co.company_id
 and c.completion_event_id = co.completion_event_id
left join public.store_order_delivery_completion_attachments_09 ca
  on ca.company_id = c.company_id
 and ca.completion_event_id = c.completion_event_id
join public.delivery_route_stops s
  on s.company_id = co.company_id
 and s.order_id = co.order_id
where co.company_id = :'company_id'::uuid
  and co.order_id = :'order_id'::uuid
  and s.route_date = date '2026-12-29';
```

## 통과 기준

| 관문 | 기대값 |
|---|---|
| 배정 | 정류장 1건, 지정 기사 일치, 실행 전 `planned` |
| 도착·완료 | 정류장 1건, `completed` 1건, 도착·완료 시각 존재, `arrived_at <= completed_at` |
| 사진 | 완료 이벤트 1건, 증빙 첨부 1건 이상 |
| 주문 | 같은 주문의 기사 배송 완료 이벤트 1건, 중복 완료 없음 |

하나라도 다르면 T6는 실패로 기록하고 운영 상태를 직접 보정하지 않는다. 관제탑이 읽기 결과와 기사 화면 오류만 모아 별도 수정 여부를 결정한다.
