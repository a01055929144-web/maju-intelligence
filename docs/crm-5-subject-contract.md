# CRM-5 · OPS 상세 화면 연결 계약

기본 OFF. FEATURE_CRM_SUBJECTS_COMPANY_IDS에 허용된 회사의 영업 관리 권한이 있는 활성 고객사 세션에서만 사용한다. 매장 문의는 기존 STORE_INQUIRY, 제휴 상담은 양쪽 PARTNER_NETWORK가 추가로 필요하다. 관리자 미리보기는 기존 읽기 전용 경로를 유지한다.

공통 경로는 /api/crm/subjects/{kind}/{id}이다. kind는 store-inquiry, partner-referral, lead-action, id는 원본 UUID다. 회사·실행자·검색용 매장 키 입력은 받지 않는다.

| 요청 | 입력 | 응답 |
|---|---|---|
| GET | 없음 | enabled, notes[], link 또는 null, candidates[] |
| POST | body (1~2000자) | id |
| PUT | leadId, customerId, storeAccountId 중 하나 이상, method, consent:true | ok, linkId |
| DELETE | 현재 linkId | ok |

- notes 원소는 id, body, createdAt이다. link는 id, leadId, customerId, storeAccountId, method다. unlink는 현재 연결 ID와 일치할 때만 수행한다.
- 후보는 kind(lead/customer/store), id, name, reason(owner/phone/business/district_name) 최대 3개다. 전화·주소·사업번호 원문은 응답에 추가하지 않는다. 제휴는 동의한 수신 회사에서만 기존 HMAC으로 확인한다.
- manual은 명시 선택, suggested_confirmed는 서버가 후보를 다시 확인한다. 리드 생성은 기존 경로에서 중복 조회 후 진행한다. P-8 미병합 링크 표에는 쓰지 않는다. 기존 matched_customer_id는 유지한다.
- 404 enabled:false는 해당 항목에서 기능 숨김, 409는 다시 조회, 503은 오류 표시, 200의 빈 배열은 0건이다. 연결을 교체할 때 먼저 기존 링크를 해제한다.
- 원천과 거래처는 같은 회사 안에서만 조회한다. 메모·링크 쓰기는 관리자 감사와 함께 커밋한다. 감사에는 메모 원문을 남기지 않는다.
- 격리 시험은 빈 PG17 crm5_synthetic에서만 tests/sql/crm5-subjects.pg17.test.sql을 사용한다. 실데이터를 담은 표는 down을 거부한다.
