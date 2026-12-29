import { AppStateScreen } from "@/components/app-state-screen";

export default function StoreLoading() {
  return (
    <AppStateScreen
      description="상품과 배송 정보를 확인하고 있습니다. 잠시만 기다려주세요."
      heading="단가표를 여는 중입니다"
      tone="loading"
    />
  );
}
