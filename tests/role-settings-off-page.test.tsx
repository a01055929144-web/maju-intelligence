import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  staff: vi.fn(),
  jobTitles: vi.fn(),
  assignments: vi.fn(),
  company: vi.fn()
}));
vi.mock("@/lib/auth", () => ({ customerHasCapability: vi.fn(() => true), getCustomerSession: mocks.session }));
vi.mock("@/lib/feature-modules", () => ({ areHoldModulesEnabled: vi.fn(() => false) }));
vi.mock("@/lib/store", () => ({
  getCompanyJobTitles: mocks.jobTitles,
  getCompanySettings: mocks.company,
  getCompanyStaffInvitations: mocks.staff,
  getCustomerAssignmentOptionValues: mocks.assignments
}));
vi.mock("../app/dashboard/settings/settings-shell", () => ({ SettingsShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("../app/dashboard/settings/staff-management-panel", () => ({ StaffManagementPanel: () => <section>직원 관리</section> }));
vi.mock("../app/dashboard/settings/role-settings-panel", () => ({ RoleSettingsPanel: () => <section>직원 · 권한 일괄 설정</section> }));
import StaffSettingsPage from "../app/dashboard/settings/staff/page";

afterEach(() => vi.unstubAllEnvs());

it("keeps staff management visible and role settings hidden while disabled", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "false");
  mocks.session.mockResolvedValue({ companyId: "company-a", companyName: "합성 회사" });
  mocks.staff.mockResolvedValue({ invitations: [] });
  mocks.jobTitles.mockResolvedValue({ jobTitles: [] });
  mocks.assignments.mockResolvedValue({ managers: [], vehicles: [] });
  mocks.company.mockResolvedValue({ name: "합성 회사" });

  const html = renderToStaticMarkup(await StaffSettingsPage());
  expect(html).toContain("직원 관리");
  expect(html).not.toContain("직원 · 권한 일괄 설정");
});
