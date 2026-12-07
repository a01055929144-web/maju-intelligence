# R33 — Claude Code: 매입가 업로드 "확인" 흐름 정리 (12/7 12:4x, 관제탑)

> 대표 12/7: "매입가 업로드 사용성 자세히 체크, 플로우가 어색하다" → 관제탑이 `components/purchase-cost-workspace.tsx`(1,248줄) 전수 확인. 실제 화면은 열어보지 못했고 **코드 기준 분석**.
> 대상 화면: `/revenue/pricing`(메뉴 "매입가 업로드"). 관련: `application/pricing/import-purchase-file.ts`(`preparePurchaseImport`·`flagSummaryLines`), `domains/pricing/purchase-excluded-codes.ts`, API `/api/price-sheets/costs/*`.
> 공통 규칙: R29·R30 0절 그대로(한 PR = 고객 행동 하나 · `Ponytail: 사용함` · `lib/store.ts` 새 함수 금지 · 시험 약화 금지 · 운영 DB·플래그·배포 금지 · 실제 거래처·단가 금지). 열린 PR 중 이 파일들을 건드리는 것 없음(12/7 확인).
> **세션**: 새 세션. PR 하나 끝날 때마다 컨텍스트 60% 넘으면 WIP 커밋·push 후 새 세션.
> **R32(첫 주문 FO-1~6)와 파일이 겹치지 않음** — 병행 가능. 단 동시에 열린 화면 PR은 1개 원칙 유지(R32 PR 병합 대기 중이면 R33 시작해도 됨).

## 0. 지금 흐름 (사실)
```
A. 적용일 → [① 엑셀 올리기]
B. 미리보기(열 정렬 전): 저장 방식(이력만 / 현재 매입가 변경=기본) · 열 맞추기 · [확인1] 합계 줄 자동 제외·다음에도 제외 · [확인2] 같은 품목·같은 날 가격 2개 → 행 선택/보류(현재가 변경일 때만)
   → [② 열 정렬]  ※ 확인2 미정리면 버튼 막힘, 이유 표시 없음
C. 열 정렬 후("저장 전 적용일 확인" + 탭): [3] 새 상품·중복 의심(신규 탭에서만) · [4] 단위 빈 칸 · [5] 단위 바뀌어 연결 재확인(원본 재업로드만) · [6] 매입·판매 단위 다름(자동 보류) · [7] 30%↑ 급변(자동 보류, [맞음]) · [8] 단위 같은 묶음 확인 · [9] 0원([보류] 눌러야) · [10] 미래 날짜(자동 보류) · [확인2 결과 재표시]
   → [③ 저장 · 현재가 후보 n품목 · 전체 이력 m행]  ※ 막힌 이유는 title 말풍선뿐
D. 저장 요약: 날짜 덮어쓰기 안내 · [11] 기준일 없는 기존가 자동 교체(여기서 처음 안내) → [확인한 날짜로 저장]
```

## 1. 확인된 문제
| # | 문제 | 근거(코드) | 등급 |
|---|---|---|---|
| a | **엑셀 양식에 일자·수량 없음** — 날짜별 저장은 적용일 필요 | `exportTemplate` 헤더 `ERP 코드,품목,규격,단위,매입처,매입가` | P1 |
| b | **선택 초기화 함정**: 저장 방식 바꾸거나 제외 체크 하나만 바꿔도 확인2 선택 전부 삭제 | 라디오 `onChange` · 제외 체크 `onChange`의 `setConflictChoices({})` | P1 |
| c | **급변 패널 제목이 "단위 확인"** · 저장 요약도 `급변+단위환산`을 "단위 확인 n개"로 합산 | `aria-label="급변 매입가 확인"` 안 `<p>단위 확인 {priceJumpReviews.length}품목…` · 요약 `단위 확인 {priceJumpReviews.length + unitConversionHolds.length}` | P2 |
| d | **막힌 이유가 안 보임**: ② 열 정렬(확인2 미정리) 이유 없음 · ③ 저장은 `title`만(휴대폰·태블릿 안 보임) | 버튼 `disabled`·`title` | P2 |
| e | **기본 처리 제각각**: 6·7·10 자동 보류 / 9 0원은 눌러야 보류 / 11 자동 교체 / 2·3·5 미선택이면 진행 불가 | 각 패널 | P2 |
| f | **확인이 B·C·D 세 곳에 흩어짐**, 남은 개수 없음 · 확인2 결과 C에서 중복 표시 | 렌더 구조 | P2 |
| g | 중복 의심(3)은 "신규" 탭에서만 해결 — 위치 안내 없음 | 탭 구조 | P2 |
| h | 저장 전 **판매가 변동 수·영향 문서 수** 안 보임(요약엔 현재 매입가 바뀜만) | 영향 문서 `details`가 저장 뒤/구 방식에서만 | P2 |
| i | "열 정렬" 명칭(실제는 열 맞추기 확인 + 상품 연결) · 저장 버튼 문구 과다 · 개발 용어 문구("원자적 복구", "기존 저장 경로 100품목", "400만 바이트", "원본 거래") · 되돌리기 비슷한 버튼 3개 | 문구 | P3 |

## 2. 작업 (순서대로, 한 줄 = PR 1개)
| 순서 | ID | 내용 | 파일 | 완료 조건 |
|---|---|---|---|---|
| 1 | **PU-1** 양식 | 엑셀 양식에 `일자`(YYYY-MM-DD)·`수량` 열 추가, 예시 1줄(가짜 품목) · 열 자동 맞추기가 새 양식 열을 바로 인식 | `purchase-cost-workspace.tsx`(`exportTemplate`) · 필요 시 `application/pricing/import-purchase-file.ts` 열 이름 사전 | 새 양식 그대로 올리면 열 맞추기 손대지 않고 날짜별 저장까지 통과(e2e) |
| 2 | **PU-2** 선택 유지 | 저장 방식 변경·제외 체크 변경 시 확인2 선택을 **지우지 않고** 아직 유효한 그룹 선택만 유지(없어진 그룹만 정리). 진짜로 무효가 되면 "n개 선택이 바뀌었어요" 안내 | 같은 파일(상태 로직만) · 로직은 `application/pricing/` 순수 함수로 빼서 단위 시험 | 단위: 라디오·제외 토글 후 기존 선택 유지 / e2e 1 |
| 3 | **PU-3** 이름·숫자 바로잡기 | 급변 패널 제목 "가격 급변 확인 n품목 · 30% 넘으면 기본 보류" · 저장 요약 "단위 확인 n · 가격 급변 n" 분리 · "② 열 정렬" → **"② 열 확인하고 상품 연결"** · ③ 버튼 문구 "③ 저장 전 확인"(숫자는 버튼 아래 한 줄) | 같은 파일(문구) | 기존 e2e 문구 바꿀 땐 **같은 요소 수·같은 단언** 유지하며 새 문구로 |
| 4 | **PU-4** 막힌 이유 글자로 | ②·③ 버튼 바로 아래에 막힌 이유 목록(글자) + 항목 누르면 그 패널/탭으로 이동·포커스. 예: "저장하려면: 같은 날 가격 2개 3건 정리 · 중복 의심 2건(신규 탭)" · `title`은 그대로 둬도 됨 | 같은 파일 + `components/purchase-import/blocking-reasons.tsx`(새) · 판정은 순수 함수 `application/pricing/purchase-import-blockers.ts`(새) | 단위: 막힘 조건별 문구 / e2e 390에서 이유 보임 |
| 5 | **PU-5** 0원 기본 보류 · 기존가 교체 미리 알림 | 0원 행은 **자동 보류(이력만)** + [반영하지 않음 확인] 문구(버튼 눌러야 보류 → 기본 보류로 통일) · "기준일 없는 기존가 자동 교체 n품목"을 C 단계 확인 목록에 미리 표시(D에서 처음 보이지 않게) | 같은 파일 | 단위·e2e |
| 6 | **PU-6** 저장 전 영향 미리보기 | 저장 요약에 "판매가 바뀜 n품목 · 영향 문서 n개" 추가(기존 계산 함수·문서 영향 API 재사용, **읽기만**, 저장 전엔 아무것도 안 바뀜) · 서버 계산이 무거우면 "저장 후 확인" 링크로 대체하고 PR에 이유 | 같은 파일 · 필요한 API는 기존 `/api/price-sheets/costs/*` 읽기 경로 | e2e: 요약에 두 숫자 |
| 7 | **PU-7** 확인 목록 하나로 (큰 개편, 플래그 `PURCHASE_IMPORT_CHECKLIST_V2` 기본 OFF) | 아래 3절 설계대로. 기존 패널은 플래그 OFF일 때 그대로 | `components/purchase-import/checklist/*`(새) · 연결만 기존 파일 | 아래 3절 완료 조건 |

PU-1~6은 **플래그 없이** 바로(동작 보존 + 표시 개선). PU-7만 플래그.

## 3. PU-7 설계 — "확인할 것" 목록 하나
> **디자인 시안(12/7 12:4x)**: https://claude.ai/code/artifact/3351192d-f842-43c5-86cf-f24886a99bcc — C 단계 확인 목록(PC, 눌러볼 수 있음) · D 저장 전 요약(PC) · 확인 목록(휴대폰). 문구·간격·색은 시안대로, 숫자·파일명·품목은 예시 → 실제 값. 요약 카드 5칸(매입 이력·현재 매입가 바뀜(인상·인하)·판매가 바뀜·영향 문서·보류 내역) · 단계 칩 1 파일 → 2 열 확인 → 3 확인할 것 → 4 저장.
- 열 확인 뒤(C 단계) 위쪽에 **확인 목록 카드 하나**: 머리 "확인할 것 7개 중 3개 남음" + 진행 막대.
- 항목 순서 고정, 해당 없는 항목은 숨김: ① 합계·제외 줄 ② 같은 날 가격 2개 ③ 새 상품·중복 의심 ④ 단위(빈 칸·판매 단위와 다름·연결 재확인) ⑤ 0원 ⑥ 가격 급변 ⑦ 자동 처리 안내(미래 날짜 보류·기준일 없는 기존가 교체).
- **기본 처리 규칙 하나**: 사람이 정해야 하는 것(② ③ ④-연결 재확인)은 **"필수"** 배지, 나머지는 **"자동 보류 · 반영하려면 [맞음]"**(⑤ ⑥ ④-단위 다름) 또는 **"안내"**(⑦). 각 항목 카드: 제목·개수·한 줄 설명·[펼치기] → 그 자리에서 해결(지금 패널 내용을 카드 안으로 옮김, 표는 그 항목 행만).
- 확인2(같은 날 가격 2개)는 **B 단계에서 빼고 C의 목록으로 이동** → ② 버튼은 열 맞추기만 확인하면 눌림(막히지 않음). 저장 방식(이력만/현재가 변경)도 **D 저장 요약으로 이동**, 기본값은 지금 그대로.
- ④-연결 재확인은 "원본 다시 올리기" 대신 **행마다 [상품 다시 고르기]**(기존 `openUnmatchedRow` 재사용) 제공, 다시 올리기는 보조 링크.
- 저장 요약(D): 저장 방식 선택 · "매입 이력 n행 · 현재 매입가 바뀜 n(인상 n·인하 n) · 판매가 바뀜 n · 영향 문서 n · 보류 n" · 날짜 한 문장("파일 날짜 사용 · 빈 날짜 n행은 {적용일}") · [저장].
- 저장 뒤: 결과 요약 + **[되돌리기] 하나**(직전 저장 복구) + [바뀐 판매가 보기]. "이번 업로드 초기화"는 저장 전에만, "올리기 취소"와 합침. 단독 [판매가 다시 계산] 버튼은 결과 카드 안 보조 링크로.
- 문구: 개발 용어 제거(원자적·원본 거래·기존 저장 경로·바이트·브라우저 임시 저장) → 사용자 말로. 오류 문구에는 다음 행동 하나만.
- 390px: 목록 카드 세로, 표는 카드(`phoneCards`)로.
- 완료 조건: 단위 — 항목별 노출 조건·필수/자동 보류 판정·남은 개수 / e2e 1440·390 — 같은 날 가격 2개 + 중복 의심 + 0원 + 급변이 섞인 파일로 목록만 따라 저장까지, 선택 유지, 막힌 이유 이동 / 플래그 OFF면 기존 e2e(`purchase-cost-atomic-batch` 등) 전부 그대로 통과.

## 4. 하지 않음
저장 API·DB 변경(필요하면 초안만 + 관제탑 보고) · 매입처 화면 · R32 파일 · 판매가 계산 규칙 변경.

## 5. 보고
`R33 · PU-n · PR #번호 · head 7자 · CI` 한 줄 + 바뀐 화면 1440·390 캡처(전/후).

## 6. 화면 흐름 · 와이어프레임 · 코드 뼈대 (12/7 12:5x 추가)
> 캔버스(같은 링크)에 **화면 흐름**(1 파일 → 2 열 확인 → 3 확인할 것 → 4 저장 전 요약 → 5 저장 결과, 조건부: 휴대폰 500행 안내 · 못 맞춘 열만 · 필수 남음 · 되돌리기)과 **와이어프레임 3장**(1 파일 올리기 · 2 열 확인 · 5 저장 결과) 추가. 3·4는 기존 시안(Main·SaveSummary·Mobile).
> PU-7에 포함: **휴대폰(390 미만 폭 또는 터치 기기)에서 500행 넘는 파일 → "PC 권장 · 그래도 계속" 한 번 안내**(막지 않음). PC→휴대폰 이어하기(서버 임시 보관)는 DB 필요 → 이번 범위 밖.

### 6-1. 파일 배치 (새 파일만, 기존은 연결만)
```text
application/pricing/purchase-import-checklist.ts   # 순수 함수: 항목 만들기·판정·남은 개수·막힌 이유 (React·fetch 금지)
application/pricing/purchase-import-blockers.ts     # PU-4: ②·③ 버튼 막힌 이유 (PU-7도 재사용)
application/pricing/purchase-import-selection.ts    # PU-2: 선택 유지(가격 2개 그룹 키 기준)
components/purchase-import/
  purchase-import-wizard.tsx        # 단계 상태(1~5)만 가짐, 데이터는 기존 workspace 훅에서 받음
  step-upload.tsx                   # 1 · 와이어프레임 WireUpload
  step-columns.tsx                  # 2 · WireColumns
  checklist/checklist-panel.tsx     # 3 · 시안 Main/Mobile (진행 막대 + 카드 목록 + 하단 막힌 이유)
  checklist/checklist-card.tsx      # 카드 1장(필수/자동 보류/안내 배지, 펼치기)
  checklist/items/*.tsx             # 항목별 본문: summary-rows · price-conflict · new-product · unit · zero · price-jump · auto-info
  step-save-summary.tsx             # 4 · 시안 SaveSummary
  step-result.tsx                   # 5 · WireResult
  blocking-reasons.tsx              # PU-4 공용
tests/unit/purchase-import-checklist.test.ts
tests/unit/purchase-import-blockers.test.ts
tests/unit/purchase-import-selection.test.ts
tests/e2e/purchase-import-checklist-v2.spec.ts      # 1440·390, 플래그 ON
```
`components/purchase-cost-workspace.tsx`: 플래그 ON이면 `<PurchaseImportWizard …/>`로 바꿔 그리고, **저장·복구·불러오기 함수(save, applyFile, load, restore…)는 그대로 넘김**(동작 복사 금지 — props로 전달). 플래그 OFF면 지금 화면 그대로.

### 6-2. 타입·순수 함수 뼈대
```ts
// application/pricing/purchase-import-checklist.ts
import type { DatedPurchaseLine } from "@/domains/pricing/purchase-cost-date";
import type { PurchasePriceConflict } from "@/domains/pricing/purchase-import";

export type ChecklistKind = "required" | "autoHold" | "info";
export type ChecklistItemId = "summaryRows" | "priceConflict" | "newProduct" | "unit" | "zero" | "priceJump" | "autoInfo";
export type ChecklistItem = {
  id: ChecklistItemId;
  kind: ChecklistKind;        // 필수 / 자동 보류 / 안내 — 화면 배지
  title: string;              // "같은 날 가격 2개"
  summary: string;            // "3건 · 현재 매입가로 쓸 줄을 골라 주세요"
  total: number;              // 해당 건수
  unresolved: number;         // required: 남은 건수 / autoHold·info: 0 (자동 처리라 막지 않음)
  rowNumbers: number[];       // 카드 펼침 · 막힌 이유에서 이동할 원본 행
};
export const CHECKLIST_ORDER: ChecklistItemId[] = ["summaryRows", "priceConflict", "newProduct", "unit", "zero", "priceJump", "autoInfo"];

export type ChecklistInput = {
  lines: DatedPurchaseLine[];                       // importedLines
  summaryRows: number[]; skippedRows: number[];     // 합계 의심·제외
  conflicts: PurchasePriceConflict[]; conflictChoices: Record<string, string>;   // "hold" | rowNumber
  unmatched: Array<{ rowId: string; missing: string[]; duplicateSuspect: boolean; notDuplicate?: boolean }>;
  unitBlankRows: number[]; unitRelinkRows: number[]; unitConversionHoldRows: number[];
  zeroRows: number[]; zeroAcknowledged: boolean;
  priceJumpRows: number[]; priceJumpConfirmedRows: number[];
  futureHoldProductCount: number; undatedReplaceCount: number;
  updateCurrentPrices: boolean;                     // 이력만 저장이면 priceConflict·zero·priceJump는 info로 내림
};
export function buildChecklist(input: ChecklistInput): ChecklistItem[];          // 해당 없는 항목은 빼고 CHECKLIST_ORDER 순서
export function checklistProgress(items: ChecklistItem[]): { done: number; total: number; requiredLeft: number };
export function canOpenSaveSummary(items: ChecklistItem[]): boolean;             // requiredLeft === 0

// application/pricing/purchase-import-blockers.ts
export type BlockingReason = { itemId: ChecklistItemId; text: string; rowNumbers: number[] };   // "중복 의심 2건(신규 탭)"
export function blockingReasons(items: ChecklistItem[]): BlockingReason[];

// application/pricing/purchase-import-selection.ts  (PU-2)
export function keepValidConflictChoices(prev: Record<string, string>, conflicts: PurchasePriceConflict[]): Record<string, string>;
//  └ 지금의 setConflictChoices({}) 세 곳을 이 함수로 바꿈: 남아 있는 그룹·후보 행의 선택만 유지

// 휴대폰 큰 파일 안내 (PU-7)
export const MOBILE_LARGE_FILE_ROWS = 500;
export function shouldWarnLargeFileOnMobile(rowCount: number, isNarrowOrTouch: boolean): boolean;
```
규칙(단위 시험으로 고정):
- `required`: priceConflict(현재가 변경 모드) · newProduct(빈 칸 또는 중복 의심) · unit(빈 칸·연결 재확인). `unitConversionHold`는 unit 카드 안 "자동 보류" 줄로만.
- `autoHold`: zero · priceJump — 기본 보류, 카드에서 [맞음 · 반영]을 누른 행만 반영. **zero도 기본 보류**(PU-5).
- `info`: summaryRows(자동 제외 결과) · autoInfo(미래 날짜 보류 n · 기준일 없는 기존가 교체 n — 교체는 카드에서 [그대로 두기] 선택 가능하면 넣고, 저장 API가 지원 안 하면 안내만).
- 이력만 저장(`updateCurrentPrices=false`)이면 priceConflict·zero·priceJump는 `info`("이력에는 모두 저장")로 내려 막지 않음.

### 6-3. 화면 상태(위저드)
```ts
type WizardStep = "upload" | "columns" | "checklist" | "summary" | "result";
// upload  --파일 읽음-->            columns
// columns --[이대로 맞음](applyFile)--> checklist
// checklist --canOpenSaveSummary--> summary   (아니면 하단 막힌 이유, 버튼 꺼짐)
// summary --[다시 확인]-->           checklist
// summary --[저장하기](save)-->      result
// result  --[이번 저장 되돌리기](restore, 확인창 1번)--> result(되돌림 표시)
// 어느 단계든(result 제외) [이번 업로드 취소] = 기존 resetCurrentImport
```
- 단계는 URL `?step=` 대신 컴포넌트 상태(새로고침 시 1로) — 업로드 내용이 브라우저 메모리에만 있으므로.
- 저장 방식 선택은 **summary 단계로 이동**(지금 B 단계 라디오는 플래그 ON에서 숨김). 바꿔도 PU-2 규칙으로 선택 유지.
- 결과 화면의 "다음 할 일" 4줄은 기존 데이터만 사용(바뀐 판매가 · 영향 문서 · 보류 · 새 상품). 없으면 그 줄 숨김.

### 6-4. e2e 시나리오 (purchase-import-checklist-v2.spec.ts)
1. 1440: 새 양식(일자·수량) 파일 → 열 확인 자동 → 확인 목록 7종 중 해당 항목만 보임 → 가격 2개 고르기 → 저장 방식 바꿔도 선택 유지 → 필수 0 → 요약 숫자 5칸 → 저장 → 결과 → 되돌리기.
2. 390: 600행 파일 → "PC 권장" 안내 → [그래도 계속] → 확인 목록 카드 세로 · 하단 막힌 이유 글자 보임 → 이유 누르면 해당 카드로 스크롤.
3. 플래그 OFF: 기존 `purchase-cost-atomic-batch` 등 그대로 통과.

## 7. 범위 조정 (대표 12/7 12:54) — **이 절이 6절보다 우선**
- **1 파일 올리기 · 2 열 확인은 새로 만들지 않음** → 지금 화면 그대로(PU-1~4의 작은 수정만 적용). 와이어프레임 1·2는 참고용.
- **PU-7 = 3 확인할 것 · 4 저장 전 요약 · 5 저장 결과만**. 시작점은 기존 [② 열 정렬](applyFile) 성공 직후. 6-1에서 `step-upload.tsx`·`step-columns.tsx`는 만들지 않음. 6-3 상태는 `"checklist" | "summary" | "result"` 3개.
- **휴대폰(폭 768 미만)**: 업로드·확인 화면 대신 **"엑셀 올리기와 확인은 PC에서" 안내 + 최근 저장 결과 4칸 + 최근 매입가 변동 + [매입 이력 전체]**(시안 Mobile). 업로드 상태는 브라우저 메모리에만 있어 PC→휴대폰 이어하기가 불가하므로. → 6절의 "휴대폰 500행 안내"(`MOBILE_LARGE_FILE_ROWS`·`shouldWarnLargeFileOnMobile`)는 **만들지 않음**. 최근 저장 결과는 기존 date-batch 상태 API(`latestBatch`) 읽기만.
- 확인 목록 배지 3종으로 통일: **필수 / 자동 보류 / 안내**(합계·제외 줄도 "안내"). 시안 반영됨.
- 단위 빈 칸 = **필수**(대표 확인 대기, 반대하면 자동 보류로 바꿈 — 판정 함수 한 줄).

## 8. PU-1 리뷰 (12/7 12:5x, 관제탑)
- 좋음: 양식 만들기를 순수 함수 `buildPurchaseTemplateCsv`로 분리 · 열 이름 사전 재사용 · 오래된 로컬 main을 건드리지 않고 origin/main 새 워크트리.
- **고칠 것 ① 예시 줄 빼기**: 가짜 품목 줄은 지우지 않고 올리면 새 상품이 생기는 위험이 남음(문구로 막기 어려움). **머리줄만** 내보내고, 쓰는 법은 화면의 [엑셀 양식] 버튼 옆 한 줄로: "일자는 YYYY-MM-DD · 수량은 숫자 · 단가는 부가세 별도". → 시험은 "머리줄 8칸·데이터 줄 0".
- **확인할 것 ② 한글 깨짐**: 엑셀에서 바로 열 때 한글이 깨지지 않게 기존처럼 UTF-8 BOM 유지(기존 `exportTemplate`/공용 CSV 함수가 붙이면 그대로 재사용, 없으면 추가) — 단위 시험에 BOM 확인 한 줄.
- 완료 조건 e2e(새 양식 그대로 올려 날짜별 저장까지)는 PR 전에 반드시. 로컬에서 못 돌리면 CI 결과로.
