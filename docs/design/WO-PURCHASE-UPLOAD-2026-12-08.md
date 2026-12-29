# 작업지시서 — 매입가 업로드 화면 디자인 맞추기 (D3-PU)

작성 2026-12-08 18시 · 관제탑(Claude) · 기준 main `origin/main`(#1998 직후) · 규칙 원본 `docs/design/DESIGN_SYSTEM.md` · 전체 후속 `docs/design/FOLLOWUP-2026-12-08.md`

## 0. 확인 결과 — 디자인이 어디까지 바뀌었나

화면: **단가 › 매입가 업로드** (`app/revenue/pricing/page.tsx` → `components/purchase-cost-workspace.tsx`, 1,482줄)

| 구역 | 파일 | 1차 규칙(색·모서리·12px) | 버튼 | 표 | 비고 |
| --- | --- | --- | --- | --- | --- |
| 업로드 본 화면 | `purchase-cost-workspace.tsx` | ✅ 맞춤(#1929) | ❌ 직접 만든 14개 | ❌ 직접 1개(새 상품 확인 표) | 브라우저 확인 창 2곳 남음, 옛 클래스 `maju-button-primary` 7 · `-secondary` 24 |
| 새 확인 목록(기본 꺼짐 `PURCHASE_IMPORT_CHECKLIST_V2`) | `purchase-import/checklist/*` · `blocking-reasons.tsx` | ✅ | ✅ 위반 0 | ✅ | R33 PU-4~7에서 새로 만든 화면, 규칙 안에서 만들어짐 |
| 매입 이력 패널 | `purchase-history-panel.tsx` | ✅ | ✅ 0(#1931·#1941·#1979) | ❌ 직접 1개 | |
| 시트 열 맞추기 | `purchase-sheet-mapper.tsx` | ✅ | ✅ 0 | ❌ 1(엑셀 미리보기 → 예외 후보) | |
| 엑셀 열 매핑 미리보기 | `excel-mapping-preview.tsx` | ✅ | ❌ 5 | ❌ 2(미리보기 → 예외 후보) | 거래처·상품 업로드와 같이 씀 |
| 행 고치기 | `import-row-editor.tsx` | ✅ | ❌ 2 | ❌ 1 | 같이 씀 |

**결론: 색·모서리·글자 크기는 바뀌었고(12/7 #1929), 버튼·표·확인 창은 아직 옛 모양.** 특히 업로드 본 화면의 "새 상품 확인 표" 안 작은 버튼들과 필터 칩이 공용 부품이 아니고, 필터 칩이 주황·빨강으로 **채워지는** 것은 "상태색은 상태 표시에만" 규칙 위반.

## 1. 막힌 것(먼저 확인)

- **#1917(Codex 03방, `[P1] 미연결 반품을 보류하고 정상 매입 이력 저장`)** 이 같은 파일을 고치는 중(60·416·658·696·777~790·828~870·1154줄 부근, +22/-9). 12/7 이후 멈춤.
  → **#1917 병합(또는 닫힘) 뒤 시작.** 시작 전 `gh pr view 1917 --json state` 확인. 오래 멈추면 관제탑이 03방에 상태 문의.
- R33 매입가 작업(PU-2~7, #1930~#1983)이 이 화면을 계속 고치고 있음 → 시작 전 `git fetch` 후 열린 PR 파일 목록에 `purchase-cost-workspace.tsx`·`purchase-import/*`가 있으면 그 PR 먼저.
- DB 변경 없음. 기능 플래그 건드리지 않음(V2 확인 목록은 기본 꺼짐 그대로).

## 2. 작업 — PR 2개로 나눔

### PR-1 `claude/design-pu-1` 업로드 본 화면 버튼·칩·확인 창 (purchase-cost-workspace.tsx만)

| 줄(대략) | 지금 | 바꿀 것 |
| --- | --- | --- |
| 800 | `window.confirm("아직 저장하지 않은 이번 업로드의 확인 내용만 초기화할까요? …")` | `useConfirm` → `confirm({ title: "확인 내용 초기화", body: 같은 문장, confirmLabel: "초기화" })` |
| 1080 | `window.confirm("직전 매입가 변경과 판매가 계산을 되돌릴까요?")` | `confirm({ title: "직전 변경 되돌리기", body: 같은 문장, confirmLabel: "되돌리기" })` — 조건식 `(!undo && !atomicBatchId && !dateBatchId) ||` 순서 그대로 유지(조건이 참이면 창 없이 return) |
| 1126 | 단가 "수정" 밑줄 글자 | `Button variant="link" size="inline" className="text-xs"` |
| 1139 · 1225 | 부가세 포함/별도 바꾸기(주황/회색 동그라미) | `Chip`(선택 = 부가세 포함, `aria-pressed`) — 주황 채움 없앰. 접근 이름(`aria-label`) 그대로 |
| 1190 | "필터" 주황 알약 | `Chip` 또는 `Button variant="accent" size="sm"` |
| 1200 | 새 상품 필터(전체·단위·중복 의심…) 동그라미, 선택 시 주황·빨강 채움, `aria-selected` | `Chip`(선택 = 청록, `aria-pressed`). 개수는 칩 안 `StatusBadge tone="warning"/"danger"`로 상태색 표시. `aria-selected` → `aria-pressed`로(역할 없는 버튼에 aria-selected는 잘못된 속성) |
| 1222 | 단위 고르기 작은 버튼(선택 청록 채움) | `Chip` 또는 `TabButton variant="chip"` — 같은 줄에 여러 개라 `size` 작게, 선택 `aria-pressed` |
| 1230 | 중복 의심 "같은 상품으로 연결"(채움)·"별도"(테두리) | `Button size="sm"` / `Button size="sm" variant="outline"` (`className="h-8 px-2 text-xs"` 허용) |
| 1231 | "중복 아님" 밑줄 | `Button variant="link" size="inline" className="text-xs text-slate-600"` |
| 1232 | 행 빼기 ✕ | `Button size="icon" variant="ghost"` + 기존 `aria-label` |
| 1354 · 1398 · 1466 | 안내 문장 안 밑줄 동작(새 상품 보기·파일 다시 고르기·다시 불러오기) | `Button variant="link" size="inline"` |

함께 할 것
- `tests/in-screen-dialogs.test.ts`의 `PENDING`에서 `components/purchase-cost-workspace.tsx` **삭제**(이제 0건 강제).
- `node scripts/check-design-rules.mjs --update` → 이 파일 raw-button 14 → 0 목표(남기면 PR에 이유).
- 옛 클래스 `maju-button-primary/secondary`(31곳)는 **이번 PR에서 건드리지 않음**(검사 통과 대상·모양 같음). 바꾸고 싶으면 별도 PR.

### PR-2 `claude/design-pu-2` 업로드 공용 미리보기·표 (excel-mapping-preview · import-row-editor · 표 예외 지정)

1. `excel-mapping-preview.tsx` 버튼 5개(127·358·373·429·472·480·676·687줄 부근 `<button>` 중 검사기에 걸리는 5개): 열 고르기·접기·다음/이전 → `Button`(variant outline/ghost, size sm), 아이콘만이면 `size="icon"` + `aria-label`.
2. `import-row-editor.tsx` 108·124줄 → `Button variant="ghost"`(`min-h-11` 유지 — 휴대폰에서도 씀).
3. 표: 업로드 미리보기 표는 **문서·미리보기 표 예외**로 지정(전체 후속 문서 D항 방식) —
   `purchase-sheet-mapper`·`excel-mapping-preview`(2)·`import-row-editor`·`base-price-import-mapping-preview` 윗줄에 `// design-exception: document-table <이유>` + 검사기(`scripts/check-design-rules.mjs`)에 이 주석이 있으면 raw-table 안 세는 규칙 추가 + `DESIGN_SYSTEM.md` 7절에 예외 한 줄.
4. 목록 표 2개는 `CommonDataTable`로:
   - `purchase-cost-workspace.tsx` 1210줄 "새 상품 확인 표"(min-w 980px, 행마다 입력·칩) → **입력이 많은 편집 표라 CommonDataTable 전환은 위험** — 예외(편집 표)로 두고 다음 차수에서 판단. PR에는 "예외 지정"만.
   - `purchase-history-panel.tsx` 이력 표 → `CommonDataTable`(정렬·CSV·`settingsKey="purchase-history"`·`phoneCards`). 기존 시험 `grep -rn purchase-history tests` 먼저.

### 06방 업로드 화면 공용 부품 계약

- `ExcelHeaderMappingPreview`에 원본 `headers`와 셀 값으로 구성한 `rows`, 화면에 필요한 `fields`를 넘긴다. `fieldMap`은 표준 필드 키에서 엑셀 헤더로 매핑한다. 부모는 `onMap`으로 받은 전체 매핑을 보관하고, 필수 매핑 뒤 `onRequestQualityReview`로 다음 단계에 연결한다.
- `ImportRowEditor`에는 행마다 고유한 `id`, 실제 `sourceRowNumber`, `originalValues`, 수정 가능한 `values`를 넘긴다. `onRowsChange`는 수정된 행을 반환한다. 새 파일이나 매핑으로 행을 다시 만들면 편집기를 새 키로 마운트한다. 복원에는 원본 값이 쓰인다.
- 파일 파싱, 필수값·회사 권한·상품 연결 검증, 미리보기 이후 저장은 호출 화면의 책임이다. 표시용 원본 행 번호와 원본 값은 보존한다. 매입가 이력 표는 매입 전용이다.

## 3. 지켜야 할 것 (Do Not Touch / Preserve)

- 저장 방식·0원 보류·같은 날 가격 선택·막힌 이유 표시(R33 PU-2~7) 동작은 **그대로**. 버튼 모양만 바꾸고 onClick·disabled 조건·접근 이름(aria-label, 버튼 글자) 바꾸지 않음.
- `useUnsavedChangesWarning`(나가기 경고)은 그대로.
- 휴대폰 화면(`PurchaseMobileHome`)은 이미 규칙 안 — 건드리지 않음.
- 주황·빨강은 개수·상태 표시(`StatusBadge`)에만, 버튼 채움 금지.

## 4. 시험

- 단위: `npx vitest run tests/purchase-cost-*.test.ts tests/purchase-import-*.test.ts tests/in-screen-dialogs.test.ts tests/cx33b-shared-ui.test.ts` + 전체 `npx vitest run`(`env -i PATH="$PATH" HOME="$HOME"`).
- e2e: `tests/e2e/purchase-cost-*.spec.ts`(특히 atomic-batch·되돌리기). 브라우저 확인 창을 `page.on("dialog")`로 받던 시험이 있으면 → 화면 안 창 `getByRole("dialog", { name: "직전 변경 되돌리기" }).getByRole("button", { name: "되돌리기" })`로 바꿈.
  확인: `grep -rn "dialog" tests/e2e/purchase-cost*`
- 화면: `npm run test:e2e:layout`(PC 1440 · 휴대폰 390), 새 상품 확인 표 가로 넘침 없는지.
- 디자인 검사: `node scripts/check-design-rules.mjs` 통과 + 기준선 숫자 줄어듦.

## 5. 완료 기준

- [ ] `purchase-cost-workspace.tsx` raw-button 0(또는 남긴 이유 명시), `window.confirm` 0
- [ ] `in-screen-dialogs` 시험 PENDING 비움
- [ ] 필터·부가세 칩: 선택 = 청록 + `aria-pressed`, 주황/빨강 채움 없음
- [ ] 업로드 미리보기 표 예외 규칙 + 이력 표 CommonDataTable
- [ ] CI 5개 초록, PR 첫 줄 `Ponytail: 사용함 (Claude Code ponytail-review)`
- [ ] 대표 확인용 PR 설명에 "눈에 띄는 변화": 새 상품 필터 칩이 주황/빨강 채움 → 청록 선택 + 숫자 배지

## 6. 대표 확인 포인트(배포 뒤)

1. 매입가 업로드 → 새 상품 확인 표: 필터 칩·단위 고르기·부가세 칩이 읽기 쉬운지
2. "초기화"·"직전 변경 되돌리기"가 화면 안 확인 창으로 뜨는지
3. 매입 이력 표: 정렬·검색·내려받기

## 7. 진행률

| 항목 | 진행률 | 비고 |
| --- | ---: | --- |
| 색·모서리·글자 크기 | 100% | #1929 |
| 새 확인 목록(V2)·이력·시트 맞추기 버튼 | 100% | |
| 업로드 본 화면 버튼 14 · 확인 창 2 | 0% | PR-1, #1917 뒤 |
| 업로드 공용 미리보기 버튼 7 · 표 6 | 0% | PR-2 |
