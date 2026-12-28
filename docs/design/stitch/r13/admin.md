# 관리자와 회사 설정 화면 감사

[13차 기준](DESIGN.md) · [공용 디자인 시스템](../../DESIGN_SYSTEM.md)

`ad2b0dd3`의 app 경로 기준. 아래 문구와 배치는 Stitch 제안이다. 390px와 1440px 모두 실측 대기. 합성 회사 A·B와 가상 역할만 사용한다.

## 화면별 Stitch 지시

한 번에 한 행씩 한국어 화면으로 만든다. 청록 700을 주 행동 하나에 쓰고 상태는 글자와 색으로 함께 표시한다. 공용 Lucide 아이콘은 제목 옆에 놓고 버튼에는 동사를 남긴다. 본문 최소 12px, 휴대폰 터치 44px, 하단 주 행동 48px. 모서리는 6·8px와 원형만 사용한다.

| 경로 | 사용자 목적 · 공용 아이콘 | 짧은 문구와 화면 지시 |
|---|---|---|
| /login | 직원 진입 · LogIn | ‘로그인’ 아래 입력 오류를 해당 칸에 붙인다. 로그인 중 중복 제출을 막는다. |
| /admin/login | 관리자 인증 · ShieldCheck | ‘관리자 로그인’을 첫 줄에 두고 실패 시 ‘입력 정보를 확인하세요’를 읽어 준다. |
| /admin | 관리 대상 찾기 · LayoutDashboard | ‘회사 찾기’를 첫 행동으로 두고 운영 상태와 회사 선택을 구분한다. |
| /admin/companies, /new | 회사 구분과 등록 · Building2 | ‘회사 추가’ 전에 검색 결과와 ‘검색 결과 없음’을 구분한다. /new는 회사 목록 하위 경로다. |
| /admin/companies/[id]/profile | 대상 확인 · Building2 | ‘회사 정보’ 옆에 합성 회사명을 고정하고 수정 항목 바로 아래 오류를 둔다. |
| /admin/companies/[id]/setup | 도입 점검 · ListChecks | ‘설정 진행’과 완료 수를 함께 표시한다. 기능 범위와 단계별 미확인을 구분한다. |
| /admin/accounts | 계정별 접근 확인 · Users | ‘계정 관리’에서 회사와 역할을 같은 행에 둔다. 권한 거절 시 ‘접근 권한이 없습니다’를 표시한다. |
| /admin/stores, /admin/links | 매장과 링크 확인 · Store, Link2 | ‘매장 찾기’와 ‘링크 확인’을 각 화면에 둔다. 발급 상태와 주문 가능 상태를 구별한다. |
| /admin/operations, /admin/system | 업무와 시스템 상태 확인 · Activity | ‘최근 확인’ 시각과 실패 항목을 먼저 보여 준다. 조회 실패에는 ‘다시 확인’을 제공한다. |
| /admin/uploads, /admin/test-orders | 처리 결과 확인 · Upload, ClipboardList | ‘처리 결과’에 성공·실패 건수를 나란히 둔다. 시험 주문은 ‘시험’ 표시를 유지한다. |
| /admin/map, /admin/market-data | 지도와 자료 확인 · Map, Database | ‘지도 보기’와 ‘자료 확인’에서 범위와 빈 결과를 먼저 읽게 한다. |
| /admin/billing, /admin/design | 비용 확인과 부품 참고 · Receipt, Palette | ‘청구 내역’은 기간과 금액을 정렬한다. ‘디자인 예시’는 공용 부품 상태별로 묶는다. |
| /dashboard/settings, 하위 company·maju·advanced | 회사 설정 찾기 · Settings | ‘회사 정보’, ‘사용 설정’, ‘고급 설정’을 나누고 저장 대상 회사를 버튼 위에 표시한다. |
| 같은 설정 아래 staff·security·account | 직원 권한과 개인 설정 구분 · Users, ShieldCheck, User | ‘직원 권한’은 대상과 변경 전후 역할을 함께 보여 준다. ‘내 계정’과 ‘보안’은 각각 독립된 제목을 쓴다. |
| 같은 설정 아래 leads·sales·routes·messaging·store-price-visibility | 업무별 적용 범위 확인 · Target, Briefcase, Route, Bell, Eye | ‘리드’, ‘영업’, ‘코스’, ‘알림’, ‘가격 공개’에 현재 상태와 적용 대상을 붙인다. 저장 실패 시 입력을 유지한다. |

## 합성 검수 절차

- 390px에서 긴 회사명과 역할을 두 줄로 표시하고 화면 가로 넘침, 키보드가 가리는 오류와 저장 버튼, 하단 안전 영역을 확인한다. 로그인은 비밀번호 표시와 제출 버튼을 각각 누를 수 있어야 한다.
- 1440px에서 회사 목록과 설정 상세의 제목을 왼쪽에 맞춘다. 탭 키로 검색부터 저장까지 이동하며 초점과 선택 회사가 보이는지 확인한다.
- 두 폭에서 회사 A에서 B로 전환할 때 이전 회사의 권한과 설정이 남는지 검사한다. 조회 중·빈 결과·권한 거절·저장 실패를 각각 확인하고 기존 접근 규칙을 따른다.
