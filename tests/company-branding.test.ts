import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/store", () => ({ supabaseRequest: (...args: unknown[]) => db(...args) }));
vi.mock("../lib/store", () => ({ supabaseRequest: (...args: unknown[]) => db(...args) }));

import { normalizeCompanySalesSlug } from "../domains/pricing/company-sales-link";
import { companySalesLinkPath, saveCompanySalesSlug } from "../lib/pricing/company-sales-link";

const company = "04ebb7bb-8da0-4723-8211-f2a947939344";

describe("짧은 영업 링크", () => {
  beforeEach(() => db.mockReset());
  it("이름 규칙: 영문 소문자·숫자·-, 2~20자, 예약어 제외", () => {
    expect(normalizeCompanySalesSlug(" EcoFarm ")).toBe("ecofarm");
    expect(normalizeCompanySalesSlug("js")).toBe("js");
    for (const bad of ["a", "-abc", "a_bc", "한글", "abcdefghijklmnopqrstu", "admin", "store"]) expect(normalizeCompanySalesSlug(bad)).toBeNull();
  });
  it("이름이 있으면 /c/<이름>, 없거나 칸이 없으면(SQL 전) 긴 링크", async () => {
    db.mockResolvedValueOnce([{ sales_link_slug: "ecofarm" }]);
    expect(await companySalesLinkPath(company)).toBe("/c/ecofarm");
    db.mockResolvedValueOnce([{ sales_link_slug: null }]);
    expect(await companySalesLinkPath(company)).toBe("/s/co-04ebb7bb8da047238211f2a947939344");
    db.mockRejectedValueOnce(new Error("column companies.sales_link_slug does not exist"));
    expect(await companySalesLinkPath(company)).toBe("/s/co-04ebb7bb8da047238211f2a947939344");
  });
  it("잘못된 이름은 저장하지 않고, 중복은 알아듣게 거절, 비우면 지운다", async () => {
    await expect(saveCompanySalesSlug(company, "a b")).rejects.toThrow("2~20자");
    expect(db).not.toHaveBeenCalled();
    db.mockRejectedValueOnce(new Error("23505 duplicate key value"));
    await expect(saveCompanySalesSlug(company, "ecofarm")).rejects.toThrow("이미 다른 회사");
    db.mockResolvedValueOnce(undefined);
    expect(await saveCompanySalesSlug(company, "")).toBeNull();
    expect(JSON.parse(String(db.mock.calls.at(-1)?.[1]?.body))).toEqual({ sales_link_slug: null });
  });
});

describe("영업 링크 주소 앞부분", () => {
  it("짧은 도메인을 정하면 그것을, 아니면 기본 주소를 쓴다", async () => {
    const { salesLinkBase } = await import("../lib/pricing/company-sales-link");
    expect(salesLinkBase("https://maju-intelligence.vercel.app")).toBe("https://maju-intelligence.vercel.app");
    vi.stubEnv("SALES_LINK_BASE_URL", "https://maju-go.vercel.app/");
    expect(salesLinkBase("https://maju-intelligence.vercel.app")).toBe("https://maju-go.vercel.app");
    vi.stubEnv("SALES_LINK_BASE_URL", "javascript:alert(1)");
    expect(salesLinkBase("https://maju-intelligence.vercel.app")).toBe("https://maju-intelligence.vercel.app");
    vi.unstubAllEnvs();
  });
});

describe("영업 링크 승인 허들 제거 (2026-12-14)", () => {
  it("opens the sales link without requiring the signup-review setting", async () => {
    const source = (await import("node:fs")).readFileSync("lib/pricing/company-sales-link.ts", "utf8");
    const resolve = source.slice(source.indexOf("export async function resolveCompanySalesLink"), source.indexOf("export async function companySalesLinkUrl"));
    expect(resolve).not.toContain("signupReviewReady");
  });
});
