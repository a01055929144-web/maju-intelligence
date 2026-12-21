# 업체/계정 승인 관리 (MAJU 관리자)

| 항목 | 내용 |
| --- | --- |
| 스티치 화면 | `projects/8763902962261760182/screens/3e6748860cbe43c2a4b7f303c93f86a8` |
| 파일 | `screen.html`(스티치 내보내기 그대로) · `pc-1440.png` · `phone-390.png` |
| 바꾸는 MAJU 화면 | 관리자 승인 화면 — 후보 `app/admin/accounts/page.tsx`(계정) · `app/admin/companies/page.tsx`(업체). **어느 쪽(또는 둘 다)인지 관제탑이 정해 주세요** |
| 상태 | 시안 — 앱 코드 변경 없음 |

> PNG는 내보낸 `screen.html`을 Chrome으로 1440 / 390 폭에 맞춰 직접 캡처한 것입니다.

## 바뀐 점
- 왼쪽 메뉴만 보라(`#4c1d95`) — 관리자 메뉴 예외 규칙 안
- 요약 카드 3개(승인 대기 5건은 amber 강조·활성 업체·정지 계정)
- 승인 대기 목록: 줄마다 상세 / 반려 / **승인(청록, 주 버튼 1개)**
- 빈 상태 카드: 실선 테두리 + 안내 문구 + "전체 업체 보기" 보조 버튼

## 쓸 공용 부품 (적용 때)
`components/app-sidebar`(`variant="admin"`) · `components/ui/card` · `components/ui/button` · `components/ui/status-badge` · `components/ui/state`(빈 상태) · `admin/admin-page-header.tsx`

## 기준 변경 제안 (DESIGN_SYSTEM.md와 다른 점)
| 시안 | 기준 | 비고 |
| --- | --- | --- |
| 보라 `#4c1d95` 고정값 | 기준 문서에 보라 값이 적혀 있지 않음 | `AppSidebar variant="admin"`의 실제 값을 따르고, 시안 값은 참고만 |
| 줄 높이 56px, 버튼 높이 40 | PC 버튼 40 / 표 줄 40 | 목록 줄이 표가 아니라 카드 줄이라 56이 필요한지 확인 필요 |
| 배지 모서리 6px, 카드 8px | 6 / 8 / full | 기준에 맞음 |
| 보조 버튼 `slate-300` 테두리 | 테두리 `slate-200` | 보조 버튼 규칙 확인 |
| 검색창이 8px 둥근 모서리 / 상단 바 높이 64 | 검색창 40 | 상단 바 높이는 기준에 없음 → `PageHeader` 따름 |
| 글꼴 Inter | 앱 실제 글꼴 | 앱 글꼴 사용 |

기준에 맞는 것: 주 버튼 청록 1개, 승인 대기 amber, 글자 12px 이상, 그림자 없음(토스트 제외), 빈 상태 실선.
