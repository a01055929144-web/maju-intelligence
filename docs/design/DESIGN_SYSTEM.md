# MAJU 디자인 고정 규칙 (2026-12-07 대표 결정 · 모든 작업 필수)

> 대표(12/7 13:01): "디자인은 공통으로 픽스하고 색상·버튼·로고·표 틀 등 고정. 계속 이상하게 만들면 안 된다."
> **이 문서가 화면 모양의 정답이다.** Claude Code·Codex·컨트롤타워 모두 따른다. 바꾸려면 대표 승인 후 이 문서를 먼저 고친다.
> 기존 기준 `docs/dispatch/2026-11-11-UI-consistency.md`(글자·탭·표·제목줄)를 흡수했다 — 다르면 이 문서가 우선.
> 범위 나누기·진행 숫자: 프로젝트 문서 `claude/design-unify-scope-2026-12-07.md`(D0~D3).

## 0. 세 가지 원칙

1. **공용 부품만 쓴다.** 버튼·배지·제목줄·탭·표·입력·창·빈/로딩/오류는 `components/ui/*`·`components/common-data-table.tsx`·`components/ui/mobile/*`에서 가져온다. 화면 안에서 새 모양을 만들지 않는다.
2. **값은 이 문서의 표에서만 고른다.** 색·글자 크기·높이·모서리·간격을 화면마다 새로 정하지 않는다. 임의 값(`text-[11px]`, `#0f8f80`, `h-[37px]` 등) 금지.
3. **공용 부품에 없는 모양이 필요하면 화면에 만들지 말고 공용 부품에 추가하는 PR을 따로** 낸다(대표 확인 후).

> **px 값 읽는 법**: 이 문서의 px는 글자 기준 100%일 때다. 앱은 화면 폭에 따라 html 글자 기준을 바꾼다(767px 이하 100% · 768~1023px 94% · 1024px 이상 88%) — tailwind 값(rem)을 쓰면 자동으로 함께 줄어든다. 그래서 **px로 직접 쓰지 말고 아래 tailwind 이름으로 쓴다.** 견본: 관리자 › 디자인 규칙(`/admin/design`).

## 1. 색

### 1-1. 주색 (하나만)

| 이름 | 값(tailwind) | 쓰는 곳 |
| --- | --- | --- |
| 주색 | `teal-700` (hover `teal-800`) · CSS `--primary` | **주 버튼**, 선택된 탭 밑줄, 링크, 포커스 링(`teal-600/30`) |
| 주색 옅게 | `teal-50` 배경 · `teal-200` 테두리 · `teal-800` 글자 | 선택된 줄·칩, 강조 버튼(`accent`) |

- 파랑(`blue-*`)·보라·인디고·초록을 **주 버튼 색으로 쓰지 않는다.** 검정 버튼(`slate-900`) 금지.
- 예외 셋만 허용: ① MAJU 관리자 왼쪽 메뉴 보라(`AppSidebar variant="admin"`·로고) ② 리드 화면 색 테마(`lead-theme-*`, 기존) ③ **카카오 로그인·공유 버튼 노랑**(카카오 규정색) — tailwind `bg-kakao`·`text-kakao-ink`, 버튼은 `<Button variant="kakao">`. 새 테마 추가 금지.

### 1-2. 바탕·글자 (회색은 slate 하나)

| 용도 | 값 |
| --- | --- |
| 화면 바탕 | `--maju-canvas` (`#f6f7f9`) |
| 카드·표 바탕 | `white` · 테두리 `slate-200` |
| 본문 글자 | `slate-900` |
| 보조 글자 | `slate-600` |
| 흐린 글자(설명·비활성) | `slate-500` (그보다 옅은 글자는 금지 — 읽기 어려움) |
| 구분선 | `slate-200` · 표 줄 구분 `slate-100` |
| 왼쪽 메뉴 | `--maju-sidebar` (`#111827`) |

`gray`·`zinc`·`neutral`·`stone` 금지(slate로).

### 1-3. 상태색 (뜻 고정 — 다른 뜻으로 쓰지 않는다)

| 뜻 | 색 | 배지 모양 | 예 |
| --- | --- | --- | --- |
| 완료·정상·이익 | `emerald` | `bg-emerald-50 text-emerald-700 border-emerald-200` | 배송 완료, 입금 완료, 판매 중 |
| 확인 필요·대기·주의 | `amber` | `bg-amber-50 text-amber-800 border-amber-200` | 접수, 확인 필요, 마감 임박, 이익 낮음 |
| 오류·손해·반품·삭제 | `rose` | `bg-rose-50 text-rose-700 border-rose-200` | 실패, 손해, 반품, 수신거부 |
| 진행 중·선택됨 | 주색 `teal` | `bg-teal-50 text-teal-800 border-teal-200` | 배송 중, 작성 중, 선택 |
| 끝남·비활성·기타 | `slate` | `bg-slate-50 text-slate-600 border-slate-200` | 취소, 만료, 숨김 |

- 행사 배지만 `orange`(🔥 행사) 허용. 그 외 `blue`·`sky`·`violet`·`pink`·`lime`·`cyan`·`red`(rose로) 상태색 금지.
- 상태는 **`StatusBadge`(공용, D1에서 추가)** 로만 표시 — 상태 이름 → 색은 한 곳에서 정한다.

### 1-4. 금지

- 색 코드 직접 쓰기(`#xxxxxx`, `rgb()`) — CSS 변수나 위 tailwind 이름만. (지도 마커·차트·인쇄 A4는 `lib/design/colors.ts` 한 곳에 모아 둔 값만.)

## 2. 글자

| 용도 | 크기 | 굵기 |
| --- | --- | --- |
| 페이지 제목 | 20px `text-xl` | bold |
| 구역 제목·카드 제목 | 16px `text-base` | semibold |
| 본문·입력칸·버튼 | 14px `text-sm` | normal / 버튼 semibold |
| 표 내용 | 13px `text-[13px]` → **공용 표 안에서만** | normal |
| 보조·설명·배지 | 12px `text-xs` | medium |

- **12px 미만 금지**(`text-[11px]`·`text-[10px]` 등). 휴대폰 화면(매장·기사)은 본문 15px·보조 13px 이상.
- 숫자·금액: `tabular-nums` + 표에서는 오른쪽 정렬. 금액은 `MoneyText`/`MoneyInput`(천 단위 쉼표, 원 단위).
- 글꼴은 `app/layout.tsx`의 기본 하나. 화면에서 글꼴 바꾸기 금지.
- 예외: 인쇄 A4 문서(`pricing-document-preview` 등)는 인쇄 규칙을 따름.

## 3. 버튼

공용 `components/ui/button.tsx`의 `Button`만 쓴다. 옛 코드의 CSS 클래스 `maju-button-primary`(=주 버튼)·`maju-button-secondary`(=outline)·`maju-button-blue`(=accent)는 Button과 같은 모양으로 맞춰 두었다 — 새 코드는 `Button`(링크는 `buttonClass()`). `<button className="bg-...">`로 버튼 모양을 직접 만들지 않는다.

| 종류(variant) | 모양 | 쓰는 곳 |
| --- | --- | --- |
| `default` (주 버튼) | 주색 채움, 흰 글자 | **한 화면(또는 한 창)에 1개만** — 저장·주문·확정 |
| `outline` (보조) | 흰 바탕 + slate 테두리 | 나머지 거의 모두 |
| `ghost` | 바탕 없음 | 표 안 작은 동작, 닫기 |
| `accent` | 주색 옅게 | 선택·필터 칩 성격 |
| `danger` (D1 추가) | rose 테두리·글자(채움 아님) | 삭제·취소처럼 되돌리기 어려운 것 — 반드시 확인창(`ConfirmDialog`) · 확인창 안의 마지막 "삭제" 버튼만 빨강 채움(공용 부품이 그림) |
| `link` | 청록 글자(마우스 올리면 밑줄) | 글자 줄 안의 동작(더 보기·선택 해제·주소 확인) — 보통 `size="inline"` |

| 크기(size) | PC | 휴대폰(매장·기사) |
| --- | --- | --- |
| 기본 | **40px** `h-10` | **44px** `h-11` |
| 작게(`sm`) | 36px `h-9` — 표·도구줄 안 | 쓰지 않음 |
| 크게(`lg`, D1 추가) | 쓰지 않음 | **48px** — 화면 아래 주 버튼(주문하기·배송 완료) |
| 아이콘(`icon`) | 36px 정사각 | 44px 정사각 |
| 누르기(`touch`) | **점주(매장)·기사 화면은 PC에서도 실제 44px** — 화면 축소와 상관없이 | 44px |

- **PC 실제 크기(12/7 대표 결정: 지금 화면 그대로)**: PC 화면은 기본 글자 크기를 줄여 둔다(`app/globals.css` `font-size: 94%`, 넓이별 11~13px). 그래서 위 PC 높이(40·36px)는 Tailwind 값(`h-10`·`h-9`) 기준이며 실제 화면에서는 약 32~37px로 그려진다. 이 축소는 바꾸지 않는다. 시험에서 PC 버튼 높이를 px로 단언하지 말고, 휴대폰 44·48px만 단언한다(`touch`는 PC에서도 실제 44px).
- 켜고 끄는 버튼(보기 전환·즐겨찾기 등)은 `aria-pressed`를 주면 공용 버튼이 선택 모양(청록 옅게)을 그린다.
- 높이는 위 표의 크기만. `h-7`·`h-8`·`h-12` 버튼 금지.
- 버튼 글자는 동작을 말한다("저장", "주문하기", "배송 완료"). "확인"·"OK" 단독 금지.
- 아이콘은 **lucide-react** 하나만, 크기 16px(`h-4 w-4`, 휴대폰 20px). PC 화면 버튼·제목에 이모지 금지(휴대폰 화면 안내 문구의 담백한 이모지만 허용 — 6차 결정). 행사 🔥·임박 ⏰ 같은 정해진 표시는 배지 컴포넌트 안에서만.
- **수정·삭제는 글자 대신 공통 아이콘**(12/26 대표 결정): 수정 = 연필(`Pencil`), 삭제 = 쓰레기통(`Trash2`). 목록 줄·카드 안의 버튼은 `components/ui/icon-action-button.tsx`의 `IconActionButton`(무엇을 고치는지·지우는지는 `label`로 — 화면 읽기·마우스 올림 글자). 즐겨찾기는 별(`Star`) + 숫자. 여러 개를 한 번에 지우는 도구줄 버튼·확인 창 버튼은 글자 그대로.
- **칩**(필터·빠른 선택·기간 고르기): `components/ui/chip.tsx`의 `Chip`(동그란 모양, 휴대폰 44·PC 32px, 켜짐은 `selected`). 동작 버튼을 칩으로 만들지 않는다.
- **눌리는 카드**(숫자 요약 카드처럼 내용이 위에서 아래로 쌓이는 것): `components/ui/card-button.tsx`의 `CardButton`. 공용 Button은 내용을 가로 가운데로 놓으므로 카드에 쓰지 않는다.
- **목록 줄 버튼**(12/8 대표 결정): 목록 한 줄 전체를 눌러 상세를 열거나 그 줄을 고를 때 `components/ui/list-row-button.tsx`의 `ListRowButton`. 아이콘·이름·보조 글자·숫자를 **가로로** 놓고 왼쪽 정렬, 높이 최소 44px. 줄끼리 이어지면 기본(테두리 없음), 줄마다 떨어져 있으면 `bordered`. 골라진 줄은 `selected`(청록 옅게, `aria-current`).
- **탭 버튼**(12/8 대표 결정): 탭 줄 전체는 `Tabs`, 화면이 탭을 직접 배치할 때는 `components/ui/tab-button.tsx`의 `TabButton` 한 개씩. `variant` 3가지만 — `underline`(화면·섹션 탭, 휴대폰 44·PC 40px) · `segment`(회색 틀 `tabSegmentGroupClass` 안의 2~4칸 보기 전환, 휴대폰 44·PC 36px) · `chip`(칩 모양 탭). 켜짐은 `selected`(`role="tab"`이면 `aria-selected`). 화면 안에서 `border-b-2` 탭·흰 칸 전환을 직접 만들지 않는다.
- 버튼 줄 순서: 오른쪽 끝이 주 버튼. 드물게 쓰는 동작은 `더보기 ▾`(`DropdownMenu`)로.

### 3-1. 휴대폰(기사·직원) 화면 부품 (12/8 대표 결정)

기사·직원 휴대폰 화면(`MobileShell`·`EmployeeMobileShell`, 어두운/밝은 테마)은 PC 공용 Button 대신 `components/ui/mobile/mobile-button.tsx`만 쓴다. 색은 테마 변수(`--mobile-*`)가 정하므로 화면 안에서 색·높이를 직접 쓰지 않는다.

| 부품 | 쓰는 곳 | 모양 |
| --- | --- | --- |
| `MobileButton variant="primary"` | 화면의 주 동작(배송 완료·저장) | 테마 강조색 채움 |
| `variant="secondary"` | 보조 동작(사진 추가·다시 보기) | 옅은 강조색 + 테두리 |
| `variant="ghost"` | 글자만(닫기·더보기) | 바탕 없음 |
| `variant="danger"` | 취소·실패 처리·삭제 | 빨강 테두리·글자(채움 아님) |
| `variant="warning"` | 확인 필요 동작(권한 다시 요청·그래도 등록·판매 지역 열기) | 주황 테두리·글자(테마 `--mobile-warning`) |
| 크기 `sm` 44 · `md` 48(기본) · `lg` 56 · `xl` 64 | 실제 px(손가락 기준) | |
| `MobileChip` | 사유·필터·빠른 선택 | 동그란 모양, 44px, 켜짐 `selected` |
| `MobileCardButton` | 정류장·매장·선택지 카드/줄 | 최소 56px, 골라짐 `selected`(강조색 테두리) |

파일 고르기처럼 label·링크로 그려야 하면 `mobileButtonClass({ variant, size })`.

### 3-2. 매장(점주) 화면 부품 (12/8 대표 결정)

매장 화면(`StoreAppShell`·첫 주문·장바구니·주문 내역)은 `components/ui/store/store-button.tsx`만 쓴다. 첫 주문 시안(R32 FO)의 큰 버튼을 기준으로 하되 모서리는 규칙 3가지만(시안의 14px → `rounded-lg`). 높이는 PC에서도 실제 px.

| 부품 | 쓰는 곳 | 모양 |
| --- | --- | --- |
| `StoreButton variant="primary"` | 주문 보내기·확인하기·주문하기 | 청록 채움 |
| `variant="outline"` | 지금 판매가로 주문·전화 | 흰 바탕 테두리 |
| `variant="soft"` | 더 담기 같은 가벼운 동작 | 옅은 회색 |
| `variant="kakao"` | 카카오로 시작·로그인 | 카카오 노랑 |
| `variant="danger"` | 배송일 바꾸기 같은 실패 회복 | 빨강 테두리·글자 |
| 크기 `md` 48 · `lg` 56(아래 큰 주문 버튼) | 실제 px | |
| `StoreChip` | 품목 분류·필터 | 44px, 켜짐 청록 채움 |
| `storeCardClass` | 단가표 카드·품목 줄·빈 안내 | `rounded-lg` 테두리 카드 |

링크(Link·a)는 `storeButtonClass({ variant, size })`. 화면 안에서 `h-14`·`rounded-[14px]` 같은 값을 새로 만들지 않는다(자동 검사가 `rounded-[…]` 임의값도 막는다).


## 4. 모서리·간격·그림자

| 항목 | 값 |
| --- | --- |
| 모서리 | 버튼·입력·배지·작은 칩 `rounded-md`(6px) · 카드·표·창 `rounded-lg`(8px) · 동그란 것(아바타·점·토글) `rounded-full` — **이 3가지만** (`rounded-xl`·`2xl` 금지) |
| 간격 | 4의 배수만(`1·2·3·4·6·8`) — 카드 안 여백 PC 16px(`p-4`)·휴대폰 12px(`p-3`), 구역 사이 24px(`gap-6`) |
| 그림자 | 기본 없음(테두리로 구분). 떠 있는 것(창·드롭다운·아래 시트)만 `shadow-lg` |
| 입력칸 | 높이 버튼과 같게(PC 40 · 휴대폰 44), `.maju-input` / 공용 입력 |

## 5. 로고·이름

- 지금 공식 로고 이미지는 없다 → **글자 로고 "MAJU"** 하나: 왼쪽 메뉴 맨 위(`AppSidebar`의 `brand`), 굵게, 흰 글자. 관리자는 "MAJU 관리자".
- 로고·이름을 화면마다 다시 그리지 않는다. 로고가 나오는 곳은 **`components/brand/maju-logo.tsx`(D1에서 추가) 한 곳**에서 그린다 — 나중에 공식 로고가 생기면 그 파일만 바꾼다.
- 고객사 로고(견적서·단가표·매장 화면에 나오는 유통사 로고)는 회사 정보에 올린 이미지 하나 → 높이 고정(PC 32px · 인쇄 40px), 늘이기·자르기 금지, 없으면 회사 이름 글자.
- 파비콘·푸시 아이콘은 `public/` 기존 파일 유지.

## 6. 표 틀

- **목록 표는 모두 `CommonDataTable`**(`components/common-data-table.tsx`). `<table>`을 화면에서 새로 만들지 않는다.
- 고정 모양: 머리줄 고정(sticky)·머리 `bg-slate-50 text-xs font-semibold text-slate-600`·줄 높이 40px(촘촘 36px)·글자 13px·숫자 오른쪽·줄 구분 `slate-100`·마우스 올림 `slate-50`·선택 줄 `teal-50`.
- 1열 선택 체크, 2열 번호(CC-38), 열 편집(보이기·순서·고정·너비 — 브라우저 저장), 정렬, 쪽 크기, 합계 줄, CSV, 빈/로딩/오류 상태 — **표마다 새로 만들지 않고 공용 기능을 켠다.**
- 휴대폰(≤640px)은 공용 표의 카드 목록 전환을 쓴다.
- 예외(공용 표 대상 아님): 입력 표(문서 편집 종이·주문서 수량 입력·전표 입력), 인쇄 A4. 이것도 색·글자·높이는 이 문서 값.

- 엑셀 원본 값·열 선택을 나란히 확인하는 미리보기나 행별 입력 표에는 바로 윗줄에 `{/* design-exception: document-table 사유 */}`를 붙인다.

## 7. 화면 틀·제목줄

| 화면 | 틀(셸) |
| --- | --- |
| 고객사 PC | `CustomerAppShell` + `AppSidebar` |
| MAJU 관리자 | `AdminAppShell` + `AppSidebar variant="admin"` |
| 매장 PC·휴대폰 | `StoreAppShell` (휴대폰은 아래 탭) |
| 직원·기사 휴대폰 | `components/ui/mobile/*` (`MobileShell`·`EmployeeMobileShell`·`BottomNav`·`BottomActionBar`·`BottomSheet`) |
| 바깥 화면(로그인·공유 링크 `/q` `/s`) | 가운데 카드형 한 가지 |

- **화면 제목은 틀이 그린다**: 고객사 화면은 `CustomerAppShell` 머리줄(메뉴 이름), 관리자는 `AdminPageHeader`, 매장은 `StoreAppShell`. 화면 안에서 `<h1>` 제목 줄을 또 만들지 않는다.
- 틀 머리줄이 없는 화면(바깥 화면·전체 화면 편집기·창 안)만 **`PageHeader`**(제목 · 설명 1줄 · 오른쪽 버튼)를 쓴다.
- 탭은 `components/ui/tabs.tsx`(밑줄형 기본·칩형 옵션), 하나씩 놓을 때는 `TabButton`(3절). 도구줄은 `components/ui/toolbar.tsx`. 검색은 `SearchInput`.
- 빈 화면·로딩·오류·권한 없음은 `components/ui/state.tsx` — 한 줄 안내 + 다음 행동 버튼.
- 창: 확인은 `ConfirmDialog`, 한 줄 입력(사유·이름)은 `usePrompt()`, 여러 칸 입력은 `Dialog`, 옆에서 여는 상세는 옆 창(D1 공용화), 휴대폰은 `BottomSheet`. 브라우저 `alert`·`confirm`·`prompt` 금지.
- 휴대폰 화면: 한 화면에 할 일 하나 · 큰 버튼 하나(12/2 카카오퀵식 결정), 가로 넘침 없음, 누르는 곳 44px 이상.

## 8. 지키는 방법 (PR마다)

1. PR 본문 **"디자인 규칙" 체크 3줄**: ① 공용 부품만 사용 ② 이 문서 값만 사용(임의 색·크기·높이·모서리 없음) ③ 화면을 바꿨으면 PC 1440·휴대폰 390 캡처 전/후.
2. 리뷰에서 위반이면 **병합하지 않는다**(기능이 맞아도). 기존 화면의 옛 모양은 그 화면을 디자인 정리(D3) 할 때 고친다 — 기능 PR에서 옛 모양을 같이 고치지 않는다(충돌 방지). 단, **새로 만드는 화면·새 줄은 처음부터 규칙대로.**
3. 자동 검사(D0 PR에서 추가): lint 규칙으로 새 코드의 `text-[Npx]`(N<12)·색 코드·금지 색 계열·`rounded-xl/2xl`·금지 버튼 높이를 경고 → 기존 개수보다 늘면 CI 실패(톱니바퀴 — 숫자는 줄기만 함).
4. 이 문서에 없는 모양이 필요하면 → 화면에 만들지 말고 "공용 부품 추가" PR을 따로(대표 확인).

## 9. 기본값 메모

12/7 대표가 "고정"을 지시해 아래 6개를 컨트롤타워 제안값으로 고정했다. 바꾸려면 대표가 말하고 이 문서부터 고친다.
주색 청록 하나 · 상태색 5가지 뜻 고정(파랑 안 씀) · 최소 글자 12px(휴대폰 13px) · 버튼 높이 PC 40/36 · 휴대폰 44/48 · 첫 정리 묶음 = 매장 주문 · 시안: D0 PR과 함께 견본 화면(`/dev/design` 또는 디자인 시안 1장)으로 대표 확인.
