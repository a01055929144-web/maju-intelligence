import "server-only";

/** No global ON switch: rollout must always name the approved company. */
export function orderQuantityStepperEnabled(companyId: string) {
  return Boolean(companyId) && (process.env.FEATURE_ORDER_QUANTITY_STEPPER_COMPANY_IDS || "").split(",")
    .some(id => id.trim() === companyId);
}
