// 배송 편성 "미연결" 점검: 어디에도 이어지지 않은 거래처·호차를 센다. 거래처의 배송차 값은 호차 이름 문자열이다(#1613 규칙).
export type LinkCheckCustomer = { id: string; name: string; deliveryVehicle?: string | null };
export type LinkCheckUnit = { name: string; isActive: boolean; currentVehicleId?: string | null; defaultDriverStaffMemberId?: string | null };

export type RouteLinkCheck = {
  /** 배송차가 비었거나, 활성 호차 이름에 없는 거래처(호차를 다시 골라야 하는 거래처). */
  unlinkedCustomers: LinkCheckCustomer[];
  blankCustomerCount: number;
  unknownVehicleCustomerCount: number;
  unitsWithoutDriver: string[];
  unitsWithoutVehicle: string[];
};

const key = (value?: string | null) => (value ?? "").trim();

export function routeLinkCheck(customers: LinkCheckCustomer[], units: LinkCheckUnit[]): RouteLinkCheck {
  const active = units.filter((unit) => unit.isActive);
  const names = new Set(active.map((unit) => key(unit.name)));
  let blank = 0, unknown = 0;
  const unlinkedCustomers = customers.filter((customer) => {
    const value = key(customer.deliveryVehicle);
    if (!value) { blank += 1; return true; }
    if (!names.has(value)) { unknown += 1; return true; }
    return false;
  });
  return {
    unlinkedCustomers, blankCustomerCount: blank, unknownVehicleCustomerCount: unknown,
    unitsWithoutDriver: active.filter((unit) => !unit.defaultDriverStaffMemberId).map((unit) => unit.name),
    unitsWithoutVehicle: active.filter((unit) => !unit.currentVehicleId).map((unit) => unit.name),
  };
}
