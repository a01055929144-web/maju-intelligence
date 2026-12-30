export type UnitRecord = {
  id: string;
  unit_name: string;
  base_quantity: number;
  is_base: boolean;
  is_confirmed: boolean;
};

export function unitKey(unit: string) {
  return unit.trim().toLocaleLowerCase("ko");
}

// numeric(14,3). Reject values which would be silently rounded on write.
export function validConversionQuantity(quantity: number) {
  return Number.isFinite(quantity) && quantity > 0 && quantity < 1e11 && Number(quantity.toFixed(3)) === quantity;
}

export function conversionPlan(salesUnit: string, purchaseUnit: string, quantity: number, rows: readonly UnitRecord[]) {
  const master = salesUnit.trim();
  const unit = purchaseUnit.trim();
  if (!master || !unit || unit.length > 40 || master.length > 40 || !validConversionQuantity(quantity))
    throw new Error("단위와 수량을 확인해 주세요. 소수 셋째 자리까지 입력할 수 있습니다.");
  if (unitKey(unit) === unitKey(master)) throw new Error("마스터와 같은 단위는 별도 환산이 필요 없습니다.");
  const base = rows.find(row => row.is_base);
  if (base && (!base.is_confirmed || unitKey(base.unit_name) !== unitKey(master)))
    throw new Error("재고 기본 단위와 상품 마스터 단위를 먼저 확인해 주세요.");
  const matching = rows.filter(row => unitKey(row.unit_name) === unitKey(unit));
  if (matching.length > 1) throw new Error("같은 단위가 여러 건입니다. 재고에서 중복을 확인해 주세요.");
  const existing = matching[0];
  if (existing?.is_confirmed && existing.base_quantity !== quantity)
    throw new Error("이미 확인한 환산 수량이 다릅니다. 기존 등록 내용을 확인해 주세요.");
  return { existing, unit, master, addBase: rows.length === 0 };
}
