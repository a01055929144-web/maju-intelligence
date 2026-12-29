import { NextRequest } from "next/server";
import { POST as saveArea } from "../app/api/customer/territories/route";
import { expect, it, vi } from "vitest";
import { GET, POST } from "../app/api/pricing-order-settings/route";
import { getDeliveryTerritories, saveDeliveryTerritory } from "../lib/store/08-delivery-territories";

const db = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ companyId: "fixture-a" }));
vi.mock("@/lib/auth", () => ({
  getRequestAuthScope: async () => ({ ok: true, companyId: session.companyId, customerSession: session }),
  getCustomerSession: async () => session,
  customerHasCapability: () => true,
}));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: () => true }));
vi.mock("@/lib/store", () => ({ supabaseRequest: db, saveDeliveryTerritory: vi.fn(), getDeliveryTerritories: vi.fn(), getCompanyStaffMemberOptions: vi.fn() }));
vi.mock("../lib/store/00-core", () => ({ supabaseRequest: db, isProductionStoreConfigured: () => true }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));
vi.mock("@/lib/pricing/store-order-feature", () => ({ storeOrderingEnabled: () => true }));

const url = "https://fixture.test/api/pricing-order-settings";
const save = (body: object) => POST(new NextRequest(url, { method: "POST", body: JSON.stringify(body) }));
const values = { cutoffTime: "21:00", cutoffDaysBefore: 1, minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 };

it("rejects a stale A form after switching to B before any write", async () => {
  session.companyId = "fixture-b";
  db.mockClear();
  const stale = { companyId: "fixture-a", name: "fixture" };
  expect((await saveArea(new Request("https://fixture.test/api/customer/territories", {method:"POST", body:JSON.stringify(stale)}))).status).toBe(409);
  for (const action of ["company", "territory"]) expect((await save({...stale, action})).status).toBe(409);
  expect(db).not.toHaveBeenCalled();
});

it("rejects an empty representation for both saves", async () => {
  db.mockResolvedValue([]);
  const territoryId = crypto.randomUUID();
  for (const body of [{action:"company", notice:"", marketPriceNotice:""}, {action:"territory", territoryId, weekdays:[2]}]) {
    expect((await save({...values,...body})).status).toBe(502);
  }
});

it("reads back territories, areas, weekdays and settings in A → B → A order", async () => {
  const tables = new Map<string, Record<string, unknown>[]>();
  db.mockImplementation(async (path: string, init?: RequestInit) => {
    const [table, query] = path.split("?");
    const params = new URLSearchParams(query);
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      const rows = Array.isArray(body) ? body : [{ id: crypto.randomUUID(), ...body }];
      expect(rows.every(row => row.company_id === session.companyId)).toBe(true);
      tables.set(table, [...(tables.get(table) ?? []), ...rows]);
      return rows;
    }
    if (!tables.has(table)) return [];
    const company = params.get("company_id");
    if (company !== "eq." + session.companyId) throw new Error("scope");
    return tables.get(table)!.filter(row => "eq." + row.company_id === company);
  });
  for (const [companyId, day] of [["fixture-a", 1], ["fixture-b", 4]] as const) {
    session.companyId = companyId;
    const territoryId = await saveDeliveryTerritory(companyId, { name: companyId, areas:["합성구"], staffMemberIds:[] });
    expect((await save({...values,action:"company",notice:companyId,marketPriceNotice:""})).status).toBe(200);
    expect((await save({...values,action:"territory",territoryId,weekdays:[day]})).status).toBe(200);
  }
  for (const [companyId, day] of [["fixture-b", 4], ["fixture-a", 1]] as const) {
    session.companyId = companyId;
    const territories = await getDeliveryTerritories(companyId);
    expect(territories).toEqual([expect.objectContaining({name:companyId,areas:["합성구"]})]);
    const result = await (await GET(new NextRequest(url + "?companyId=forged"))).json();
    expect(result.settings.notice).toBe(companyId);
    expect(result.territoryRules).toEqual([expect.objectContaining({territory_id:territories[0].id,delivery_weekdays:[day]})]);
  }
});
