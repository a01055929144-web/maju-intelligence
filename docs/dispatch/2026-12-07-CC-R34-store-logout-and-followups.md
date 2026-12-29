# R34 — Claude Code: 매장 로그아웃 + 남은 리뷰 수정 (12/7 18:1x, 관제탑)

> 대표 지시: "너가 클로드코드한테 지시해". 아래 순서대로, 한 줄 = PR 1개.
> 공통: `git fetch` → 열린 PR 파일 겹침 확인 → `claude/<작업>` 브랜치 → PR(첫 줄 `Ponytail: 사용함`) → **관제탑 리뷰 댓글 확인 후** 병합. [버그]·CI 실패는 고친 뒤 초록에서만. 디자인은 `docs/design/DESIGN_SYSTEM.md`만.

## 0. 지금 상태 (관제탑이 처리함)
- #1930 PU-2 병합(15b604a). #1932 배포 기록 병합.
- #1923·#1924: #1920으로 대체 — 병합 금지(댓글 남김, 닫지 않음).
- 운영 `567c613` 배포 + `FIRST_ORDER_V2`·`NEW_STORE_REVIEW_V2` **대표 회사만 켜짐**(15:2x).

## 1. 작업 (순서대로)

| # | 작업 | 내용 |
|---|---|---|
| 1 | **#1934 FO-7 고치기** | PR 댓글 그대로: ① CI `Check generated schema document` 초록 ② `components/partners/new-store-confirm.ts` → `application/partners/` ③ 1440·390 캡처. 결제 조건·적용 단가표 SQL은 **초안만**(운영 적용 금지). 스위치가 대표 회사에 켜져 있으니 병합 후 배포 때 바로 보임. |
| 2 | **ST-1 매장 로그아웃** (`claude/st-1-store-logout`) | 아래 2절 |
| 3 | **PU-3** | R33 지시서 그대로. PU-2 보완 포함: 다시 고르면(정리 필요 0개) '선택이 바뀌었어요' 안내 지우기. |
| 4 | PU-4 → PU-7 | R33 지시서 순서. 단위 빈칸 '필수' 여부는 대표 결정 전 — 지금은 '확인 필요'로 두기. |

## 2. ST-1 매장 로그아웃 (지금 없음 — 12/7 확인)

현재: 매장 화면(`components/store-app-shell.tsx`)에 로그아웃 버튼·API 없음. `clearStoreSession()`(lib/auth.ts)은 있음, 쓰는 곳은 `logout-all`·`store/connection`뿐.

- **API**: `app/api/store/logout/route.ts` — `POST` → `clearStoreSession()`만(관리자·고객사 로그인은 그대로) → `{ ok: true }`. 같은 출처 확인. `npm run check:auth-boundaries` 통과.
- **PC**: 매장 사이드바 맨 아래 `[로그아웃]`(공용 `Button` 보조, 고객사 셸 `CustomerAccountActions`와 같은 자리·모양) + 아래 `LogoutAllLink to="/store"`.
- **휴대폰**: 아래 메뉴는 그대로. `매장 정보`(`/store?view=info`) 화면 맨 아래 `[로그아웃]`(보조 버튼, 높이 44 이상).
- 누르면 `window.location.href = "/store"` → "카카오로 로그인" 카드가 보여야 함.
- 기능 스위치 없음(기본 기능, 누른 사람 세션만 끝냄 — 관제탑 판단).
- **시험**: route 단위 1개(매장 쿠키만 지움) + e2e 1440·390(버튼 보임 → 누름 → 로그인 카드).
- **하지 않음**: 카카오 계정 연결 해제, 다른 기기 세션 끊기.

## 3. 보고 (PR마다)
`작업 · PR # · head · CI` 한 줄 + 남은 것. 막히면 바로 보고.
