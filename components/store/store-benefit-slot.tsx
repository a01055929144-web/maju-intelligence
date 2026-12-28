export type StoreBenefitPlacement = {
  companyId: string;
  storeAccountId: string;
  benefits: readonly { id: string; title: string; partnerLabel: string }[];
};

// 08방의 혜택 표시 전까지 공간을 차지하거나 이벤트를 전송하지 않는다.
export function StoreBenefitSlot(_props: { placement?: StoreBenefitPlacement }) {
  return null;
}
