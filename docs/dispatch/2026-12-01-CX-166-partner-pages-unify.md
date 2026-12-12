# CX-166 매출처·매입처 페이지 통일 (12/1 17:52 대표 요청, 관제탑)

> 담당: **03방**(화면·Use Case) + SQL 초안도 03방 → 00방 SQL 검토 → 대표 승인 → 관제탑 적용. 기본 OFF, 플래그 `PARTNER_PAGES_V2`(대표 회사 allowlist).
> Owner Domain: **customer**(매출처) · **purchasing/supplier**(매입처). 공통 부품은 `components/partners/*`(이미 `PartnerDirectory` 있음, 전표·원장 탭 공용).

## 대표 요청 (원문 요지)
- 매출처·매입처 상세가 서로 다름 → **같은 탭·같은 칸**으로.
- 탭: **기본정보 · 품목/단가 · 전표 · 거래원장** (4개). 매입처 **업로드 이력 탭 제거**.
- 목록은 표 형태로 **좌우 스크롤 없이 크게**.
- 매입처 위 카드 3개(활성 매입처·매입 상품·원가 비교 가능) **제거** → 숫자는 목록 헤더 한 줄에.

## 지금 코드 (main 기준, 관제탑 확인)
| | 매출처 `/crm/timeline` (`components/customers/sales-partner-directory.tsx`) | 매입처 `/purchasing/suppliers` (`components/product-supplier-workspace.tsx`) |
|---|---|---|
| 탭 | 기본 정보·품목/단가·전표·원장·메모·영업 기록·지도 | 기본 정보·품목/단가·전표·원장·메모·업로드 이력 |
| 기본정보 | 읽기 전용(주소·연락처·이메일·업종) + "원장에서 수정" | 입력 폼(사업자번호·대표자·담당자·연락처·이메일·결제조건·메모) |
| 연락처 여러 개 | DB 있음 `customer_contacts`(role·name·phone·memo·is_primary·sort_order) | **없음** — `product_suppliers.contact_name/phone/email` 1개 |
| 결제조건 | **없음** | `product_suppliers.payment_terms` |
| 계산서 이메일 | `normalized_customers.tax_invoice_email` | `product_suppliers.tax_invoice_email` |
| 주소 | `address` + `delivery_base_address`/`delivery_address_detail`(배송용) | `address` + `address_detail` |
| 레이아웃 | 목록 + 오른쪽 상세 나란히 → 목록이 좁아 칸 잘림 | 같음 + 위에 카드 3개 |

## 바뀐 모습
### 목록 (두 페이지 같음)
- 표가 **화면 전체 폭**. 상세는 행을 누르면 **오른쪽에서 여는 시트**(폭 560~640px, 닫으면 표 전체). 모바일은 아래에서 올라오는 시트.
- 표 칸(기본): 번호 · 표시 상호 · 사업자번호 · 대표자 · 연락처(대표 1개) · 결제조건 · 최근 거래일 · 이번 달 거래액 · 미수금(매출처)/미지급금(매입처). [열 편집] 유지. 1440px에서 좌우 스크롤 없음.
- 헤더 한 줄: `매입처 39곳 · 매입 상품 1,000개 · 원가 비교 가능 91개` / `매출처 22곳 · 이번 달 거래 n곳 · 미수 n곳`. 카드 3개 삭제.
- 버튼: [+ 등록] [엑셀 올리기] [전표 쓰기] 그대로.

### 상세 탭 (두 페이지 같음, 4개)
1. **기본정보** — 같은 폼 부품 하나(`PartnerProfileForm`), 읽기·수정 같은 화면, [저장] 한 번.
   - 상호(표시명) · 사업자등록번호(10자리 검증·국세청 상태 표시 있으면 재사용) · 대표자 · 주소(카카오 검색) · 상세주소
   - **연락처 여러 개**: 행 추가/삭제/대표 지정 — 역할(대표·담당·경리·배송 등)·이름·전화·메모
   - **계산서 받을 이메일**(`tax_invoice_email`)
   - 결제조건(예: 월말 마감 익월 10일)
   - 메모(기존 메모 탭 내용을 이리로)
   - 매출처만: 배송 주소·배송 호차는 "배송 정보" 접힘 칸(기존 배송 필드 그대로, R26-V 호차 드롭다운 재사용). 영업 기록·지도는 기본정보 아래 **링크 2개**로(탭에서 뺌, 기능은 그대로).
2. **품목/단가** — 매출처: 판매 품목·단가 / 매입처: 매입 품목·확정 원가(지금 탭 재사용).
3. **전표** — 공용 `PartnerDocumentsTab`(이미 공용).
4. **거래원장** — 공용 `PartnerLedgerTab`(이미 공용, 입금·지급 배분 #1603 포함).
- **업로드 이력 탭 제거**. 업로드 이력은 `매입가 업로드` 화면에 이미 있으므로 데이터는 지우지 않음.

### 추가로 넣을 값 (관제탑 제안, 대표 확인 전까지 화면에 "선택 입력")
| 값 | 이유 | DB |
|---|---|---|
| 업태 · 종목 | 세금계산서 필수 칸 | 새 칸 |
| 거래 상태(거래 중 · 중지) | 매출처 `relationship_status`, 매입처 `is_active` — 표시를 같은 말로 | 있음(표시만 통일) |
| 마감일 · 결제일(숫자) | 결제조건 글을 계산 가능한 값으로(미수·미지급 알림 기준) | 새 칸 |
| 거래 계좌(매입처: 지급 계좌 / 매출처: 입금 받을 우리 계좌 아님) | 매입처 지급용 | 새 칸, 화면에 뒤 4자리만 |
| 사업자등록증 · 통장사본 파일 | 이미 `business_license_file_url`(둘 다)·`bank_account_file_url`(매출처) | 있음 |
| 담당 직원 | 매출처 `assigned_staff_member_id` 있음 — 매입처도 같게 | 매입처 새 칸 |

## DB (SQL 초안 1개, 03방)
- `supplier_contacts` 새 표 — `customer_contacts`와 같은 칸(company_id·supplier_id·role·name·phone·email·memo·is_primary·sort_order), (company_id, supplier_id) FK, RLS + service_role만. 기존 `product_suppliers.contact_*` 값은 대표 연락처 1행으로 옮김(원래 칸은 지우지 않음).
- `customer_contacts`에 `email` 칸 추가(매입처와 같게).
- `normalized_customers`에 `payment_terms` · `memo`(없으면) · `business_type`(업태) · `business_item`(종목) · `closing_day` · `payment_day`.
- `product_suppliers`에 `business_type` · `business_item` · `closing_day` · `payment_day` · `bank_name` · `bank_account_last4` · `assigned_staff_member_id`. (전체 계좌번호는 저장 안 함 — 필요해지면 별도 결정)
- up/down/PG17 시험. 기존 칸 삭제·이름 변경 없음.

## 작업 순서 (PR 나눔)
| PR | 내용 | DB |
|---|---|---|
| P1 | 목록 전체 폭 + 상세 시트 + 매입처 카드 3개 → 헤더 한 줄 + 업로드 이력 탭 제거 (두 페이지 같은 `PartnerDirectory` 레이아웃) | 없음 |
| P2 | SQL 초안(위) → 00방 검토 | SQL |
| P3 | `PartnerProfileForm` 공용 기본정보(연락처 여러 개·계산서 이메일·결제조건·메모) — 매출처 "원장에서 수정" 대신 바로 수정. SQL 적용 전에는 기존 칸만 쓰고 새 칸은 숨김 | P2 승인 뒤 새 칸 |
| P4 | 메모·영업 기록·지도 탭 정리(메모 → 기본정보, 나머지 링크) | 없음 |

## 지키기
기존 e2e 문구·요소 수 유지(바뀌는 탭은 시험을 새 구조로 옮기되 확인 항목 수 줄이지 않음) · 매입가는 매장 화면 노출 금지 · 연락처 원문은 운영 화면 안에서만(로그·문서 금지) · 실제 거래처 이름·번호를 시험·문서에 넣지 않음 · `lib/store.ts` 새 함수 금지(도메인 폴더에) · 1440·390 캡처.
