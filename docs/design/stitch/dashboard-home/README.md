# dashboard-home — 고객사 홈

- 대응 화면: `/dashboard` (메뉴 "홈"), 기본 탭 "오늘 할 일". PC `screen-pc.html` + `pc-1440.png`, 휴대폰 `screen.html` + `phone-390.png`.
- 기능은 `components/home-sales-dashboard.tsx` 그대로: 탭 3개(오늘 할 일·현황판·성과, 대표·관리자만), [지도]·[모바일 영업], 급한 업무 목록(매입가 미업로드·회사 정보 채우기·관심 높음·오늘 다시 연락), 새로 들어옴·관심 높음 리드(최대 3곳), 요약 카드 5개(새로 연 매장·문자 가능·브레이크·재연락·폐업 확인).
- 시안에서 바꾼 것: PC에서 업무 목록을 맨 위로, 리드 두 목록 2열, 요약 5열. 휴대폰은 한 열 + 버튼 44px.
- 현황판·성과 탭은 이번 시안에 없다(기존 그대로).
- 메뉴는 `lib/customer-navigation.ts` 순서. 가짜 데이터·2026 날짜.
- **한계**: Stitch 생성 시간 초과로 HTML 직접 조립, 운영 캡처 기반 아님.
- 쓸 공용 부품: `PageHeader`, `components/ui/*`, `ui/status-badge`.

## 기준 변경 제안
| 항목 | 시안 | 기준 | 비고 |
|---|---|---|---|
| 카드 그림자 | 없음 | 그림자 없음 | 기존 코드는 `shadow-sm`·hover 그림자 → 제거 제안 |
| 점수 뱃지 | full 둥근 | full 허용 | 기준 안 |

## 현황판·성과 탭 (추가)
- 현황판: `screen-pc-status.html`+`pc-1440-status.png`, `screen-status.html`+`phone-390-status.png` — 오늘 숫자(신규 리드 7일·영업 리드), 오늘 배송 운영 카드.
- 성과: `screen-pc-performance.html`+`pc-1440-performance.png`, `screen-performance.html`+`phone-390-performance.png` — 영업 흐름(신규·연락·협의·계약), 이번 달 연락한 리드, 채널별 연락(전화·문자·DM·톡톡·이메일·팩스·방문), 성과 자세히 보기 링크.
- 기능은 `components/home-sales-dashboard.tsx` 그대로. 두 탭은 대표·관리자만 보임(코드 주석 기준). 시안은 기존 카드 그림자·큰 색 카드 대신 고정 기준(그림자 없음·상태색 뜻 고정)으로 정리했으니 적용 시 `DESIGN_SYSTEM.md` 기준 확인. 숫자는 가짜 값, 직접 조립(Stitch 시간 초과).
