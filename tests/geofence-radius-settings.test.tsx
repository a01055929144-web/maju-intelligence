import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CompanySettingsForm } from "../app/dashboard/settings/settings-form";
import type { CompanySettings } from "../lib/store";

const settings = (fieldGeofenceRadiusM?: 300 | 500 | 1000): CompanySettings => ({
  id: "synthetic-company",
  name: "합성 회사",
  businessType: "식자재 유통",
  fieldGeofenceRadiusM,
  originAddress: "",
  ownerName: "합성 대표",
  status: "active",
  updatedAt: "2026-12-02",
});

describe("company geofence radius setting", () => {
  it("stays hidden before the SQL column is readable", () => {
    expect(renderToStaticMarkup(<CompanySettingsForm hideAside initial={settings()} sections={["company"]} />)).not.toContain("현장 위치 확인 반경");
  });

  it("shows only the three approved choices after the SQL column is readable", () => {
    const html = renderToStaticMarkup(<CompanySettingsForm hideAside initial={settings(500)} sections={["company"]} />);
    expect(html).toContain("현장 위치 확인 반경");
    for (const value of ["300m", "500m", "1,000m"]) expect(html).toContain(value);
    expect(html).not.toContain("700m");
  });
});
