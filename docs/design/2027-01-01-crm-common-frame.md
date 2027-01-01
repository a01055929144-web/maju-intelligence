# 공용 CRM 틀 — 문의 · 상담 · 영업기록을 한 구조로 (대표 1/1 21:22)

> "문의, 상담, 영업기록 등 같은 CRM 구조인 것 같은데 공용 디자인 틀로 만들어서 관리하는 게 좋을 것 같아."
> PR-V1(비브 받은 상담 보강)·PR-V2(매장 문의 보강)는 **이 틀 위에서** 한다(따로 만들지 않음).

## 1. 공통 구조(모든 CRM 화면이 같은 모양)
| 칸 | 내용 |
|---|---|
| 목록(Inbox) | 상단 요약 숫자(새로 N · 진행 중 N · 기한 넘김 N) · 단계 탭 · 필터(기간·지역·담당) · 검색 · `CommonDataTable`(PC) / 카드(390) · 빈/오류/권한 없음 상태 |
| 상세(Detail) | 머리(상대 이름·지역·출처·받은 시각) · 단계 표시(stepper) · 연락처 칸(권한자만, 복사) · 요청 내용 · 다음 행동 버튼(단계별 1~2개) · **이력 타임라인**(시각·누가·무엇) · 메모 입력 · 연결 바로가기(리드/거래처/매장) |
| 배지 | 메뉴에 '새로' 수, 기한 넘김은 경고 색(상태색 뜻 고정) |

## 2. 코드 구조(DDD, 데이터는 합치지 않음)
- `domains/crm/` — 도메인: `CrmItem`(kind, 제목, 상대, 단계, 연락처 공개 여부, 기한), `CrmStage`(공통 3단계 **새로 → 진행 중 → 끝남** + 출처별 세부 단계), `CrmEvent`(시각·행위자·종류·메모). React·Supabase 모름.
- 출처별 어댑터(application): `store-inquiry`(store_inquiries + 상태 변경 audit) · `partner-referral`(partner_referrals + partner_referral 이력) · `lead-action`(lead_actions, 영업기록) · 관리자 보기(읽기 전용, 전화 가림). 각 어댑터가 `CrmItem`/`CrmEvent`로 바꿔 줌.
- `components/crm/` — `CrmInbox` · `CrmDetail` · `CrmStageStepper` · `CrmTimeline` · `CrmSummary` · `CrmNoteForm`. 공용 부품(`components/ui/*`, `StatusBadge`, `CommonDataTable`, `PageHeader`)만 사용, 새 색·크기 금지.
- 페이지는 어댑터 + 틀만 연결: `/partners/inquiries` · `/partners/referrals` · 리드 상세 '영업기록' 탭 · `/admin/inquiries`.

## 3. 단계 맵
| 공통 | 매장 문의 | 제휴 상담 | 영업기록(리드) |
|---|---|---|---|
| 새로 | 새 문의 | 보냄 | 할 일 |
| 진행 중 | 연락함 | 수락 · 연락 · 견적 | 연락 · 방문 · 견적 |
| 끝남 | 끝남 | 첫 거래 · 종료 · 연락 거부 | 거래 시작 · 보류 |

## 4. 메모·이력 저장
- 1단계: 각 출처의 기존 이력(상태 변경 audit, lead_actions)만 타임라인에 표시. 메모는 출처에 메모 칸이 있는 곳만.
- 2단계(SQL 승인 필요): 공용 `crm_notes(company_id, source_kind, source_id, body, created_by, created_at)` — RLS 회사 분리, 초안+down+PG17.

## 5. 작업 순서(지시서)
| 코드 | 방 | 내용 |
|---|---|---|
| CRM-1 | OPS 05 | `domains/crm` 모델 + `components/crm` 틀 + **매장 문의 어댑터**로 `/partners/inquiries`를 틀로 교체(기능 동일, 상세·타임라인 추가). e2e 390·1440 |
| CRM-2 | OPS 08 | **제휴 상담 어댑터** → `/partners/referrals` 교체 + 광고사(영업 메뉴 없는 회사) 로그인 시 받은 상담 요약이 첫 화면 |
| CRM-3 | OPS 06 | **영업기록 어댑터** → 리드 상세 '영업기록' 탭을 같은 타임라인으로 |
| CRM-4 | OPS 07 | `/admin/inquiries` 읽기 전용 보기(전화 가림)를 같은 틀로 |
| CRM-5 | ERP 13 | `crm_notes` SQL 초안 + 메모 API(승인 뒤 CRM-1~3에 연결) |
- CRM-1이 병합되기 전에는 CRM-2~4는 어댑터·시험만 먼저(틀 파일 동시 수정 금지 — 공유 파일 한 번에 한 작업).
- 완료 기준: 세 화면이 같은 목록·상세·타임라인 모양, 중복 컴포넌트 0, 기존 동작 회귀 시험 통과.

## 6. 상대가 누구인지 알게 되면 리드·거래처와 연결(대표 1/1 21:25)
> "문의한 매장 또는 개인이 어떤 매장인지 알게 된다면 리드랑 연결해야 하지 않나?"

현재: `store_inquiries`(store_name·phone)·`partner_referrals`(store_key·store_name)에 리드/거래처 연결 칸이 없음 → 문의·상담이 리드 이력과 따로 논다.

- **공용 연결 표(CRM-5에 포함, SQL 승인 필요)** `crm_subject_links(company_id, source_kind, source_id, lead_id, customer_id, store_account_id, method 'manual'|'suggested_confirmed', linked_by, linked_at)` — 한 건에 리드·거래처·매장 중 아는 것만, 회사 분리 RLS, 연결/해제 이력은 admin_audit_logs.
- **후보 찾기(자동 연결은 하지 않음, 사람이 확인)**: ① 전화번호 같음(리드·거래처·매장 점주) ② 사업자번호(받았을 때) ③ 같은 시군구 + 상호 비슷함. 상세 화면 '이 매장인가요?' 후보 1~3개 → [연결].
- **후보가 없으면 [리드로 만들기]**: 기존 리드 생성 경로(중복 검사 포함)를 그대로 호출 — 새 생성 경로 만들지 않음(CLAUDE.md 4절).
- **제휴 상담**: store_key → 매장 계정 → 연결된 거래처 → `matched_customer_id` 리드로 후보 자동 제시(같은 회사 안에서만). 다른 회사(제휴사) 리드는 만들지 않고 그 제휴사 안에서 새 리드.
- **연결되면**: 리드 상세 '영업기록' 타임라인에 문의·상담 이력이 함께 보이고(CRM-3), 문의·상담 상세에는 리드/거래처 바로가기. P-8(리드 1 ↔ 같은 사업자번호 거래처 N)과 같은 연결 규칙을 씀.
- 작업: CRM-5(ERP 13) 표·후보 찾기 함수 → CRM-1·2 상세에 '연결/리드로 만들기' → CRM-3 타임라인 합치기.
