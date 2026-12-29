export type BlockerTarget = "catalog" | "mapping" | "conflicts" | "relink" | "units" | "suspects";
export type BlockingReason = { target: BlockerTarget; text: string };

/** ② 열 확인 버튼이 막힌 이유. 파일을 올린 상태에서만 씁니다. */
export function alignBlockers(input: { missingColumns: string[]; previewError?: string; unresolvedConflicts: number }): BlockingReason[] {
  const reasons: BlockingReason[] = [];
  if (input.missingColumns.length) reasons.push({ target: "mapping", text: `${input.missingColumns.join("·")} 열 고르기` });
  else if (input.previewError) reasons.push({ target: "mapping", text: input.previewError });
  if (input.unresolvedConflicts) reasons.push({ target: "conflicts", text: `같은 날 가격 2개 ${input.unresolvedConflicts}건 정리` });
  return reasons;
}

/** ③ 저장 버튼이 막힌 이유. 새 상품 자체는 저장 때 자동 생성하므로 막지 않습니다. */
export function saveBlockers(input: { relinkRows: number[]; missingUnits: number; suspects: number }): BlockingReason[] {
  const reasons: BlockingReason[] = [];
  if (input.relinkRows.length) reasons.push({ target: "relink", text: `단위가 바뀐 ${input.relinkRows.length}행 상품 연결 다시 확인` });
  if (input.missingUnits) reasons.push({ target: "units", text: `단위 빈 칸 ${input.missingUnits}개 채우기` });
  if (input.suspects) reasons.push({ target: "suspects", text: `중복 의심 ${input.suspects}건 정리(신규 탭)` });
  return reasons;
}
