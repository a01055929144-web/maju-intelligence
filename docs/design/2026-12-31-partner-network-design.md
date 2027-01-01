# 제휴 네트워크 · 상담 전달 · 귀속 정산 통합 설계 (MJ-P0-02~06) — 1장

작성 2026-12-31 관제탑 · 근거: 사업기획서 v1.0, 개발구현점검서(12/31) · **설계만, 대표 승인 전 SQL·코드 없음**

## 0. 대표 결정 반영 (12/31 08:14)
- 파일럿: **강남구 = 제이에스리테일**, **평택시 = 중앙식자재** — **두 지역 모두 같은 흐름**(단가표·QR·주문·배송·수금 + 제휴 혜택·상담 전달·귀속 정산). (08:18 대표 정정: "강남, 평택 둘다 똑같은데")
- **광고대행은 지역 무관**(전국 참여 1곳, 지역 중복 제한 대상 아님).
- 지역 단위는 **시·군·구**(평택시·강남구를 같은 구조로). 코드는 하나, 지역은 설정값.

## 1. 재사용 (새로 만들지 않음)
| 필요 | 이미 있는 것 | 쓰는 방법 |
|---|---|---|
| 지역 | `delivery_territory_areas.administrative_area`, 리드 주소 | 참여 지역 키 = 행정 시군구 문자열(예: `서울특별시 강남구`, `경기도 평택시`) |
| 매장 공통 식별 | `store_profiles` · `business_permit_leads` 정규화 | 상담·귀속의 매장 키 |
| QR 유입 | 회사 영업 링크(`companies.sales_link_slug`) · `store_inquiries.source_code` | 최초 유입사 = 이 QR의 회사 |
| 혜택 노출·상담 기록 | `ad_region_groups` · `ad_store_benefits` · `ad_store_events`(0행) | 혜택 카드·노출/클릭/상담 이벤트 그대로. **건당 과금(`unit_fee_krw`)은 쓰지 않음(0 고정)** |
| 거래·수금 | 주문·전표·입금(ERP-34·48) | 귀속 정산의 증빙 |

## 2. 새로 필요한 것 (표 3개 + 기존 표 열 몇 개)
| 표 | 핵심 열 | 규칙 |
|---|---|---|
| `partner_memberships` | company_id · category(`general`·`seafood`·`meat`·`liquor`·`oil`·`ads`) · region(시군구, `ads`는 `*`) · status(`active`·`paused`·`ended`) · starts/ends · plan_amount_won · note | **같은 region × 같은 category에 active 1곳만**(`ads`는 예외: 전국 1곳). 변경 이력은 감사 로그 |
| `partner_referrals` | id · store_key · source_company_id(QR 유입사) · target_company_id(상담 대상) · category · consent_at · consent_policy_version · status(`sent`·`accepted`·`rejected`·`contacted`·`quoted`·`first_trade`·`closed`) · due_at · idempotency_key | 점주가 고르고 **동의한 대상에게만** 전달. 같은 매장×대상 진행 중 1건. 연락 거부는 영구 차단 |
| `attributed_trades` | id · referral_id · company_id · store_key · evidence(주문/전표/외부 엑셀 행 ID) · supply_amount(부가세 제외) · collected_amount · refund_amount · period_month · status(`candidate`·`approved`·`excluded`) · exclude_reason · approved_by | **월별 수동 승인표**. 2% = 승인된 (정상 수금 공급가[부가세 제외] − 반품) × 0.02. 기거래처·미수 제외. **귀속은 그 매장과의 거래가 끝날 때까지**(기간 상한 없음). 자동 청구 없음 |
| `partner_referrals`(종료) | relationship_ended_at · end_reason(`store_closed`·`contract_ended`·`manual`) | 거래 종료는 **사람이 표시**(폐업 확인·해지·수동). 3개월 무거래면 "종료 확인 필요"로만 알림(자동 종료 안 함) |
| `ad_store_benefits`(열 추가) | benefit_kind(`first_trade_promo`·`paid_ad`) · cost_cap_won · cost_bearer | 첫 정상 결제 매장당 1회 홍보 · 유료 광고는 실제 결제액의 1~2%. **비용 부담·상한은 협의 후 설정**(기본값 없음 → 값이 없으면 지급 대기로만 쌓임) |

## 3. 흐름 (강남 제이에스리테일 · 평택 중앙식자재 공통)
1. **QR 방문(비로그인)** → QR 준 유통사(제이에스 또는 중앙)의 단가표·행사 먼저 → 주소 확인(시군구) → 그 지역 active 참여사의 **다른 분야** 혜택 카드(광고는 항상). 주소 불명이면 "상담 요청"만.
2. **상담 요청** → 대상 선택 + 연락 동의(필수) → `partner_referrals` 생성 → 대상사 알림(기존 웹 푸시) · 마주 관리자 운영함.
3. **대상사 처리** → 수락/반려 · 담당자 · 다음 연락일 → 견적 → 첫 거래.
4. **귀속** → 첫 거래·수금 증빙 연결 → 월말 `attributed_trades` 후보 자동 수집 → 마주가 검토·승인 → 2% 명세(PDF/엑셀) → 유통사 확인·이의 → 수동 청구.
5. **홍보 혜택** → 첫 정상 결제 확인 → 매장당 1회 지급 대기 → 광고사 완료 → 비용 상한 내 기록.

두 지역 모두 같은 코드·같은 화면. 그 지역에 active 참여사가 없는 분야는 카드가 안 보일 뿐이다(광고는 전국이라 두 지역 모두 보임).

## 4. 화면 (기존 관리자 셸에 4개)
| 화면 | 내용 |
|---|---|
| 제휴 참여 | 지역×분야 표, 충돌 표시, 추가·중지·종료 |
| 상담 운영함 | 유입사→대상사, 동의 시각, 상태, 기한 넘김 강조 |
| 귀속 정산 | 월별 후보·승인·제외 사유·2% 합계, 명세 내려받기 |
| 홍보 혜택 | 지급 대기·완료·취소, 비용 합계 |

## 5. 개발 순서 · 방 배정(승인 후)
| 단계 | 작업 | 방 | DB |
|---|---|---|---|
| D1 | `partner_memberships` + 관리자 "제휴 참여" | ERP 10 | SQL 초안 → 승인 |
| D2 | QR 공개 혜택(비로그인, 지역 확인, 다른 분야만) | OPS 07 | 없음(조회만) |
| D3 | `partner_referrals` + 상담 요청·전달·운영함 | OPS 05 · ERP 13 | SQL 초안 → 승인 |
| D4 | `attributed_trades` 월 수동 정산표 | ERP 13 | SQL 초안 → 승인 |
| D5 | 홍보 혜택 1회 지급표(`ad_store_benefits` 열 추가) | ERP 11 | SQL 초안 → 승인 |
| D6 | 합성 E2E 12개(점검서 5장 시나리오) | ERP 09 | 없음 |

## 6. 대표 결정 (12/31 08:18 확정)
1. 2% 귀속 기간: **거래 종료까지**(상한 없음, 종료는 사람이 표시)
2. 2% 기준: **정상 수금된 공급가(부가세 제외)** − 반품
3. 첫 홍보 비용 부담·상한: **협의 후 설정**(관리자 화면에서 입력, 그전엔 지급 대기만)
4. 분야 겹침: **전문성이 달라 겹치지 않음** — 종합식자재·축산·수산·주류·식용유·광고는 각각 독립 분야(같은 지역·같은 분야만 1곳)
5. 두 지역 같은 흐름(강남 제이에스리테일 · 평택 중앙식자재)
