import { describe, expect, it } from "vitest";
import { defaultRoleGroupFor } from "../domains/organization/default-role-group";
import { resolveRolePermissions } from "../domains/organization/role-settings";

const effective = (member: Parameters<typeof defaultRoleGroupFor>[0]) => {
  const { groupKey, overrides } = defaultRoleGroupFor(member);
  return resolveRolePermissions(groupKey, overrides);
};

describe("default role group for members without a stored group", () => {
  it("owner and manager keep everything", () => {
    expect(effective({ role: "owner" })).toContain("manage_staff_permissions");
    expect(effective({ role: "manager" })).toContain("manage_staff_permissions");
  });
  it("a regular employee gets everything except changing staff permissions", () => {
    const permissions = effective({ role: "sales", permissionRole: "staff" });
    expect(permissions).toEqual(expect.arrayContaining(["delivery_app", "sales_leads_map", "orders_fulfillment", "cost_prices", "export_data", "pc_access"]));
    expect(permissions).not.toContain("manage_staff_permissions");
  });
  it("a temporary worker starts with the delivery screen only (no orders, money or contact list)", () => {
    expect(effective({ role: "driver", permissionRole: "temporary" })).toEqual(["delivery_app"]);
  });
});
