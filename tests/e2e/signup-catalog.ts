export const store = {
  source: "catalog", title: "전체 상품", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 0,
  validUntil: "2099-12-31", priceAvailable: true, canOrder: true, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] },
  nextDeliveryDate: "2099-01-06", selectedDeliveryDate: "2099-01-06", notice: "", marketPriceNotice: "",
  policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [],
};
export const egg = (price: number, promo: boolean) => ({ productId: "egg", name: "합성 왕란", category: "합성분류", brand: "", spec: "30구", unit: "판", isMarket: false, taxType: "exempt", price,
  todayBasePrice: null, lastDispatch: null, ...(promo ? { badge: "행사", endsOn: "2099-01-05" } : {}) });

