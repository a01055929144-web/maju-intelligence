# 오늘의 배송 코스 (매장/현장 모바일)

| 항목 | 내용 |
| --- | --- |
| 스티치 화면 | `projects/8763902962261760182/screens/5f8932e24506412ea8786d933929badc` |
| 파일 | `screen.html`(스티치 내보내기 그대로) · `pc-1440.png`(참고용) · `phone-390.png` |
| 바꾸는 MAJU 화면 | `/mobile/today` → `app/mobile/today/page.tsx` |
| 상태 | 시안 — 앱 코드 변경 없음 |

> PNG는 내보낸 `screen.html`을 Chrome으로 직접 캡처한 것입니다(390 폭은 iframe으로 폭을 고정). 휴대폰 시안이라 `pc-1440.png`는 참고용입니다. 카드 속 사진은 스티치가 만든 임시 이미지입니다.

## 바뀐 점
- 상단: 제목·날짜·권역 + 진행 배지 "3/8 완료" + 진행 막대
- 정류장 카드: 정차 번호·시간, 업체명, 주소, 전화/지도 버튼(높이 44), 상차 위치 사진, 방문 메모
- 카드 안 개별 "배송 완료" 버튼 제거 → **하단 고정 "배송 완료" 버튼 1개**(높이 48)
- 하단 탭 3개: 오늘의 코스 / 배송 내역 / 내 정보

## 쓸 공용 부품 (적용 때)
`components/ui/mobile/BottomActionBar` · `BottomNav` · `MobileButton`(`size` 44/48) · `MobileListRow` · `MobileShell` / `EmployeeMobileShell` · `components/ui/chip` · `components/ui/progress`
(현재 화면은 `MobileDriverRouteWorkspace`, `NextStopCardHeader`, `MobileDeliveryProofPanel` 등을 씀 — 바꿀 때 기능은 그대로 두고 껍데기만 교체)

## 기준 변경 제안 (DESIGN_SYSTEM.md와 다른 점)
| 시안 | 기준 | 비고 |
| --- | --- | --- |
| 카드·버튼 모서리 4px(`rounded-lg`=4px), 칩이 12px 둥근 모서리 | 6 / 8 / full | 카드 8, 칩 full로 교체 |
| 상단 바·하단 탭에 그림자 | 그림자는 떠 있는 층에만 | 위쪽 바·하단 탭은 경계선으로 |
| 본문 15px, 배지 13px | 20/16/14/13/12 | 15px는 기준에 없음 → 14 |
| "대기" 칩이 연한 노랑 배경 | 대기 = amber | amber 칩으로 교체 |
| 글자 굵기 900(스티치 토큰) | 헤드 700 | 700 |
| 주색 `#005c55`/`#0f766e` 혼용, 설정에 파랑(`#1d4ed8`) 보조색 포함(화면에서는 안 씀) | 주색 teal-700 하나 | 보조색 제거 |
| 하단 고정 버튼 + 하단 탭이 겹쳐 쌓임(버튼 64px 위) | 확인 필요 | `BottomActionBar`와 `BottomNav` 겹침 규칙을 관제탑이 정해 주세요 |

기준에 맞는 것: 휴대폰 버튼 높이 44/48, 주 버튼 청록 1개, 글자 12px 이상, 카드 그림자 없음.
