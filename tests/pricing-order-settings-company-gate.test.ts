import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {NextRequest} from "next/server";
const {db,auth}=vi.hoisted(()=>({db:vi.fn(),auth:vi.fn()}));
vi.mock("@/lib/auth",()=>({getRequestAuthScope:auth}));
vi.mock("@/lib/store",()=>({supabaseRequest:db}));
vi.mock("@/lib/feature-flags",()=>import("../lib/feature-flags"));
vi.mock("@/lib/pricing/feature",()=>import("../lib/pricing/feature"));
vi.mock("@/lib/pricing/store-order-feature",()=>import("../lib/pricing/store-order-feature"));
vi.mock("@/domains/pricing/access",()=>({canManagePriceSheets:()=>true}));
vi.mock("@/domains/order/order-rules",()=>import("../domains/order/order-rules"));
import {GET,POST} from "../app/api/pricing-order-settings/route";
const company="00000000-0000-4000-8000-000000000001";
beforeEach(()=>{vi.clearAllMocks();vi.stubEnv("PRICE_SHEETS_ENABLED","true");vi.stubEnv("STORE_ORDERING_ENABLED","true");vi.stubEnv("STORE_LINK_SECRET","synthetic-test-secret-longer-than-32-characters");vi.stubEnv("STORE_PUBLIC_BASE_URL","https://store.example.test");vi.stubEnv("FEATURE_PRICING_COMPANY_IDS",company);vi.stubEnv("FEATURE_STORE_ORDERING_COMPANY_IDS",company);vi.stubEnv("HOLD_MODULES_ENABLED_COMPANY_IDS","");auth.mockResolvedValue({ok:true,companyId:company,customerSession:{role:"owner"}});db.mockResolvedValue([])});
afterEach(()=>vi.unstubAllEnvs());
it.each(["FEATURE_PRICING_COMPANY_IDS","FEATURE_STORE_ORDERING_COMPANY_IDS"])("%s blocks reads and writes before data access",async flag=>{vi.stubEnv(flag,"");vi.stubEnv("HOLD_MODULES_ENABLED_COMPANY_IDS",company);expect((await GET(new NextRequest("https://test/api/pricing-order-settings"))).status).toBe(404);expect((await POST(new NextRequest("https://test/api/pricing-order-settings",{method:"POST",body:"{}"}))).status).toBe(404);expect(db).not.toHaveBeenCalled()});
it("reads the session company with HOLD off",async()=>{expect((await GET(new NextRequest("https://test/api/pricing-order-settings?companyId=forged"))).status).toBe(200);expect(db.mock.calls.every(c=>String(c[0]).includes("company_id=eq."+company))).toBe(true)});

it("returns a saved store due rule without rewriting it",async()=>{
 db.mockImplementation(async(path:string)=>{
  if(path.startsWith("store_order_settings?")) return [{company_id:company}];
  if(path.startsWith("store_order_customer_rules?")) return [{company_id:company,payment_due_rule:"월말"}];
  return [];
 });
 const companyBody=await (await GET(new NextRequest("https://test/api/pricing-order-settings"))).json();
 expect(companyBody.settings.payment_due_rule).toBeUndefined();
 const storeBody=await (await GET(new NextRequest("https://test/api/pricing-order-settings?customerId=10000000-0000-4000-8000-000000000001"))).json();
 expect(storeBody.rule.payment_due_rule).toBe("월말");
});

it("requires the order permission when role permissions are enabled",async()=>{
 vi.stubEnv("ROLE_PERMISSIONS_ENABLED","true");
 auth.mockResolvedValue({ok:true,companyId:company,customerSession:{role:"owner",rolePermissionGroup:"owner",rolePermissions:[]}});
 expect((await GET(new NextRequest("https://test/api/pricing-order-settings"))).status).toBe(403);
 expect((await POST(new NextRequest("https://test/api/pricing-order-settings",{method:"POST",body:"{}"}))).status).toBe(403);
 expect(db).not.toHaveBeenCalled();
 auth.mockResolvedValue({ok:true,companyId:company,customerSession:{role:"owner",rolePermissionGroup:"owner",rolePermissions:["orders_fulfillment"]}});
 expect((await GET(new NextRequest("https://test/api/pricing-order-settings"))).status).toBe(200);
});

it("returns only scoped weekday fallback and server preview time without changing settings", async()=>{
 db.mockImplementation(async(path:string)=>path.startsWith("company_profiles?")?[{delivery_weekdays:[1,3],private_phone:"PRIVATE-CANARY"}]:[]);
 const response=await GET(new NextRequest("https://test/api/pricing-order-settings?companyId=forged"));
 const body=await response.json();expect(body.companyWeekdays).toEqual([1,3]);expect(body.previewAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
 expect(JSON.stringify(body)).not.toContain("PRIVATE-CANARY");expect(db.mock.calls.every(([path,options])=>path.includes("company_id=eq."+company)&&(!options||!options.method||options.method==="GET"))).toBe(true);
});

it("saves one approved store due rule and clears the approval", async()=>{
 const customerResponse=await POST(new NextRequest("https://test/api/pricing-order-settings",{method:"POST",body:JSON.stringify({
  action:"customer",customerId:"10000000-0000-4000-8000-000000000001",weekdays:null,cutoffDaysBefore:null,
  cutoffTime:null,minimumAmount:null,minimumPolicy:null,deliveryFee:null,paymentDueRule:"15일"
 })}));
 expect(customerResponse.status).toBe(200);
 expect(JSON.parse(String(db.mock.calls.at(-1)?.[1]?.body))).toMatchObject({company_id:company,payment_due_rule:"15일"});
 const clearResponse=await POST(new NextRequest("https://test/api/pricing-order-settings",{method:"POST",body:JSON.stringify({
  action:"customer",customerId:"10000000-0000-4000-8000-000000000001",weekdays:null,cutoffDaysBefore:null,
  cutoffTime:null,minimumAmount:null,minimumPolicy:null,deliveryFee:null,paymentDueRule:null
 })}));
 expect(clearResponse.status).toBe(200);
 expect(JSON.parse(String(db.mock.calls.at(-1)?.[1]?.body))).toMatchObject({company_id:company,payment_due_rule:null});
});

it("rejects an unapproved due rule before writing",async()=>{
 const response=await POST(new NextRequest("https://test/api/pricing-order-settings",{method:"POST",body:JSON.stringify({
  action:"customer",customerId:"10000000-0000-4000-8000-000000000001",weekdays:null,cutoffDaysBefore:null,
  cutoffTime:null,minimumAmount:null,minimumPolicy:null,deliveryFee:null,paymentDueRule:"10일"
 })}));
 expect(response.status).toBe(400);expect(db).not.toHaveBeenCalled();
});

it("does not overwrite a due rule when an older client omits it",async()=>{
 const response=await POST(new NextRequest("https://test/api/pricing-order-settings",{method:"POST",body:JSON.stringify({
  action:"customer",customerId:"10000000-0000-4000-8000-000000000001",weekdays:null,cutoffDaysBefore:null,
  cutoffTime:null,minimumAmount:null,minimumPolicy:null,deliveryFee:null
 })}));
 expect(response.status).toBe(200);
 expect(JSON.parse(String(db.mock.calls.at(-1)?.[1]?.body))).not.toHaveProperty("payment_due_rule");
});
