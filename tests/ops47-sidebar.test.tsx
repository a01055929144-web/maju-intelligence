import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CustomerAppShell } from "@/components/customer-app-shell";
import { customerSidebar } from "@/lib/customer-sidebar";
import type { CustomerSession } from "@/lib/auth";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/order-fulfillment-feature", () => ({ orderFulfillmentEnabled: () => true }));

it("renders enabled links before effects and scopes them to the current session", () => {
  const session = { companyId: "synthetic", workspaceRole: "owner" } as CustomerSession;
  function html(initialSidebar: ReturnType<typeof customerSidebar>) {
    return renderToString(<CustomerAppShell active="dashboard" initialSidebar={initialSidebar} companyName="합성" title="합성">본문</CustomerAppShell>).split("</aside>")[0];
  }
  expect(html(customerSidebar(session))).toContain('href="/orders/fulfillment"');
  expect(html(customerSidebar(null))).not.toContain('href="/orders"');
  expect(html(customerSidebar({ ...session, rolePermissionGroup: "delivery", rolePermissions: ["delivery_app"] }))).not.toContain('href="/orders"');
});
