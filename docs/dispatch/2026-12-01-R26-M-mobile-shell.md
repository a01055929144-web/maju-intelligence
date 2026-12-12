# R26-M 모바일 화면 틀 통일 — 직원(배송·영업)·매장 한 틀 (12/1 10:34 대표 피드백)

## 대표 피드백 (휴대폰 캡처 7장)
1. 배송 화면(`/mobile/today`)과 영업 화면(`/mobile/sales`)이 **서로 다른 틀**이라 연결이 매끄럽지 않고 통일성이 없다(하단 메뉴 3칸 vs 5칸, "배송 화면" 버튼으로 오감, 위쪽 배송/신규/영업/가는 길 칩이 하단 메뉴와 겹침).
2. **하단 메뉴를 누르면 같은 페이지 안에서 스크롤만 내려간다** → 페이지로 바뀌어야 한다.
3. 리드가 많으면 스크롤이 길어 보기 어렵다 → **리드 목록을 배송 코스처럼 아래에서 올렸다 내렸다(바텀 시트)**.
4. 이 틀을 **매장 모바일에도 그대로 써서 중복 코드를 만들지 않는다.**

## 원인 (관제탑 코드 확인, main 8c20e36)
- 공용 모바일 부품은 이미 있다: `components/ui/mobile/` — `MobileShell`(위 제목·뒤로·동작 1개 + 아래 영역), `BottomNav`(역할 공용), `BottomSheet`(docked·높이 조절), `SlideToConfirm`, `BottomActionBar`, `MobileListRow`.
- 그런데 화면마다 쓰는 법이 다르다:
  - 영업 `components/mobile-sales-workspace.tsx`(569줄): `BottomNav` 항목이 `/mobile/sales#lead-map`, `#lead-list` **해시 앵커** → 스크롤. 위쪽 칩 버튼도 `scrollIntoView`. 지도·리드·할 일이 **한 페이지에 세로로 쌓임**. `MobileShell` 안 씀.
  - 배송 `components/mobile-driver-route-workspace.tsx` + `app/mobile/today/page.tsx`: `BottomSheet`(지금 할 일) 사용, 하단 메뉴 "배송 기록" = `/mobile/today#delivery-history` 해시.
  - 매장 `components/store-app-shell.tsx`: `BottomNav` + `?view=` **페이지 이동**(이쪽이 맞는 방식). `MobileShell`은 `app/store/page.tsx`·`store-member-views.tsx` 일부만.
- 운행 시작/종료 밀기(`SlideToConfirm`)가 배송·영업 두 화면에 각각 있음.

## 목표 틀 (모든 역할 공통)
```
┌ MobileShell 위: [‹] 제목 · 상태칩(근무 중/운행 중) · 동작 1개 ┐
│ 본문: 페이지 하나 = 한 가지 일                                │
│  - 지도 있는 페이지 = 지도 전체 + BottomSheet(목록, 끌어 올림/내림) │
└ BottomNav: 실제 페이지 주소(해시·스크롤 금지)                 ┘
```
### 직원(배송·영업 한 앱) — 하단 메뉴 5칸(가운데 카메라)
| 메뉴 | 주소 | 내용 |
|---|---|---|
| 오늘 | `/mobile/today` | 운행 시작/종료(한 곳만), 오늘 코스 요약, 할 일 카드 → 누르면 해당 페이지로 이동 |
| 지도 | `/mobile/map` | 지도 전체 + **BottomSheet 목록**: 탭 = 배송 정류장 / 신규 / 영업 / 리마인드(지금 위쪽 칩을 시트 안 필터로 이동), 정렬 = 가까운 순·추천 |
| 📷 | (가운데) | 현장 기록(사진·위치) |
| 리드 | `/mobile/leads` | 리드 목록 페이지(검색·필터·일괄 변경), 항목 → `/mobile/leads/[id]` 상세 |
| 기록 | `/mobile/history` | 배송 기록·컨택 이력 |
- 배송 권한만 있는 기사는 리드 칸 대신 "정류장" 목록(같은 BottomNav, 항목만 다름). 역할별 항목은 **한 곳**(`lib/mobile/nav-items.ts`)에서 결정.
- "배송 화면" 버튼, 위쪽 배송/신규/영업/가는 길 칩 → 제거(시트 탭·하단 메뉴로 대체).
- 바텀 시트: 배송 코스 시트와 **같은 `BottomSheet`**, 높이 3단(살짝·반·전체), 지도 핀 누르면 시트가 반으로 올라와 그 항목 표시. 목록은 가상 스크롤 없이 처음 30개 + "더 보기".
- 기존 `/mobile/sales` → `/mobile/map`으로 이동(redirect), `#lead-map`·`#lead-list`·`#delivery-history` 링크는 해당 페이지로 redirect.

### 매장 모바일 — 같은 부품
- `store-app-shell.tsx` 모바일을 `MobileShell` + 같은 `BottomNav`로(이미 페이지 이동 방식이라 틀만 맞춤). 메뉴: 홈 / 주문 / 주문 내역 / 내 매장.
- 장바구니는 직원 화면과 같은 `BottomSheet`(docked)로 — 매장용 시트를 새로 만들지 않는다.
- 결과: 직원·매장이 `components/ui/mobile/*`만 쓰고, 화면별 자체 하단 메뉴·스크롤 이동 코드는 남기지 않는다.

## 작업 나누기 (00방 배정)
| ID | 작업 | 담당 | 파일 |
|---|---|---|---|
| M1 | 직원 앱 틀: `MobileShell` 적용, 하단 메뉴 페이지화(`/mobile/map`·`/mobile/leads`·`/mobile/history` 새 페이지), 해시 링크 redirect, 운행 시작/종료 한 곳, 역할별 메뉴 `lib/mobile/nav-items.ts` | 07방(CX-165 보류 중이라 비어 있음) | `app/mobile/*`, `components/mobile-sales-workspace.tsx`(쪼개기), `components/mobile-driver-route-workspace.tsx` |
| M2 | 지도 + 리드 **바텀 시트**(배송 시트와 같은 `BottomSheet`, 탭·정렬·핀 연동) | 07방(M1 다음) | `components/mobile-map-sheet.tsx`(새, 배송·영업 공용) |
| M3 | 매장 모바일을 같은 틀로: `MobileShell`+`BottomNav`, 장바구니 `BottomSheet` | 06방(O1 F3-2와 같은 매장 파일이라 O1 다음) | `components/store-app-shell.tsx`, 매장 주문 화면 |
| M4 | 390 레이아웃 e2e: 하단 메뉴 누르면 **주소가 바뀌는지**(스크롤 아님), 시트 3단 높이, 매장·직원 같은 하단 메뉴 높이 | 05방 | `tests/e2e/*` |

## 규칙
- 기능 플래그 `MOBILE_SHELL_V2` 기본 OFF + 대표 회사 → 켜고 실사용 확인 후 넓힘. OFF면 지금 화면 그대로.
- `components/ui/mobile/*` 수정은 07방만(다른 방은 쓰기만). 새 공용 부품이 필요하면 07방에 요청.
- 기존 e2e 문구·요소 수 유지(`tests/e2e/delivery-day.ts` 등), 새 페이지는 새 시험으로.
- 출입 비밀번호·연락처 노출 규칙(CX-73) 그대로 — 정류장 카드는 08방 #1548 것을 시트 안에서 재사용.
- `lib/store.ts`에 새 함수 금지(R7).

## 완료 기준
직원 휴대폰에서 하단 메뉴 4칸+카메라가 **페이지 이동**으로 동작, 지도 페이지에서 리드·정류장 목록을 시트로 올렸다 내렸다 볼 수 있고, 매장 휴대폰도 같은 위/아래 틀. 화면별 자체 하단 메뉴·해시 스크롤 코드 0.
