import { redirect } from "next/navigation";
import { listVehicleMaster } from "@/application/delivery/manage-vehicle-master";
import type { DeliveryRouteUnit } from "@/domains/delivery/route-unit";
import type { VehicleMaster } from "@/domains/delivery/vehicle-master";
import { customerHasCapability, getCustomerSession } from "@/lib/auth";
import { isCiLayoutFixturesEnabled } from "@/lib/ci-layout-fixtures";
import { areHoldModulesEnabled } from "@/lib/feature-modules";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { getCompanyStaffMemberOptions, getCustomerMaster, getDeliveryTerritories, listDeliveryRouteUnits, vehicleMasterRepository } from "@/lib/store";
import { RouteLinkCheckPanel } from "../route-link-check-panel";
import { RouteUnitManagementPanel } from "../route-unit-management-panel";
import { SettingsShell } from "../settings-shell";
import { TerritoryManagementPanel } from "../territory-management-panel";

export default async function RouteSettingsPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/dashboard/login");
  let [territories, staff, routeUnits, vehicleMaster] = await Promise.all([
    getDeliveryTerritories(session.companyId).catch(() => []),
    getCompanyStaffMemberOptions(session.companyId).catch(() => []),
    listDeliveryRouteUnits(session.companyId).catch(() => []),
    listVehicleMaster(vehicleMasterRepository, session.companyId).catch(() => ({ available: false, vehicles: [] }))
  ]);
  if (isCiLayoutFixturesEnabled()) {
    territories = [{ id: "fixture-territory", name: "강남 권역", isActive: true, areas: ["서울특별시 강남구"], defaultStaff: [] }];
    staff = [{ id: "fixture-driver", name: "김배송", role: "driver" }, { id: "fixture-driver-2", name: "이대체", role: "driver" }];
    routeUnits = [{ id: "fixture-route-unit", companyId: session.companyId, territoryId: "fixture-territory", territoryName: "강남 권역", name: "1호차", currentVehicleId: "fixture-vehicle", currentVehicleName: "냉장 트럭", currentVehiclePlateNumber: "12가3456", defaultDriverStaffMemberId: "fixture-driver", defaultDriverName: "김배송", isActive: true, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" } satisfies DeliveryRouteUnit];
    vehicleMaster = { available: true, vehicles: [{ id: "fixture-vehicle", companyId: session.companyId, name: "냉장 트럭", plateNumber: "12가3456", fuelType: "diesel", status: "active", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" } satisfies VehicleMaster] };
  }
  const canManage = customerHasCapability(session, "manage_company");
  const onePageEnabled = isFeatureEnabled("DELIVERY_OPS_ONE_PAGE", session.companyId);
  const linkCustomers = !onePageEnabled ? [] : isCiLayoutFixturesEnabled()
    ? [{ id: "fixture-customer-1", name: "테스트 거래처 01", deliveryVehicle: "" }, { id: "fixture-customer-2", name: "테스트 거래처 02", deliveryVehicle: "1톤" }, { id: "fixture-customer-3", name: "테스트 거래처 03", deliveryVehicle: "1호차" }]
    : (await getCustomerMaster(session.companyId).catch(() => ({ customers: [] }))).customers.map((customer) => ({ id: customer.id, name: customer.customerName, deliveryVehicle: customer.deliveryVehicle }));
  return (
    <SettingsShell activePath="/dashboard/settings/routes" routeTabLabel={onePageEnabled ? "배송 편성" : undefined} session={session} showHoldModules={areHoldModulesEnabled(session.companyId)} subtitle={onePageEnabled ? "호차를 중심으로 배송 직원과 차량을 한 곳에서 연결합니다." : "배송 권역과 호차·차량 연결을 관리합니다."} title={onePageEnabled ? "배송 편성" : "권역·호차"}>
      <RouteUnitManagementPanel canManage={canManage} initialRouteUnits={routeUnits} initialStaff={staff} initialTerritories={territories} initialVehicles={vehicleMaster.vehicles} onePageEnabled={onePageEnabled} />
      {onePageEnabled ? <RouteLinkCheckPanel canManage={canManage} customers={linkCustomers} units={routeUnits} /> : null}
      <TerritoryManagementPanel key={session.companyId} companyId={session.companyId} canManage={canManage} initialStaff={staff} initialTerritories={territories} />
    </SettingsShell>
  );
}
