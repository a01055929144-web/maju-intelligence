import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isolatedAssignmentBoundaryMode, assertAssignmentWriteAllowed } from "../lib/order-assignment-boundary-feature";
const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/store/00-core", () => ({ getDefaultCompanyId: () => "synthetic-company", isProductionStoreConfigured: () => true, supabaseRequest: mocks.request }));
import { saveRouteOrderConfirmation } from "../domains/route/infrastructure/route-confirmation";
describe("isolated actual route confirmation boundary", () => {
 beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("NODE_ENV","test"); vi.stubEnv("VERCEL_ENV","");
  vi.stubEnv("SUPABASE_URL","http://127.0.0.1:54321");
  vi.stubEnv("ORDER_ASSIGNMENT_BOUNDARY_ENABLED","true"); vi.stubEnv("ORDER_ASSIGNMENT_BOUNDARY_COMPANY_IDS","synthetic-company"); });
 afterEach(() => vi.unstubAllEnvs());
 it("keeps the real manual writer payload and calls only the locked RPC",async()=>{
  await saveRouteOrderConfirmation("synthetic-company"," 합성 기사 ",["synthetic-customer"],"합성 담당자");
  expect(mocks.request).toHaveBeenCalledTimes(1);
  expect(mocks.request.mock.calls[0][0]).toBe("rpc/write_route_plan_confirmation_locked_09");
  expect(JSON.parse(mocks.request.mock.calls[0][1].body)).toMatchObject({p_company_id:"synthetic-company",p_driver_name:"합성 기사",
   p_customer_ids:["synthetic-customer"],p_confirmed_by:"합성 담당자",p_append:false});
 });
 it("does not fall back to an unguarded RPC on an excluded company or RPC failure",async()=>{
  await expect(saveRouteOrderConfirmation("other-company","기사",[])).rejects.toThrow("assignment_boundary_company_forbidden");
  expect(mocks.request).not.toHaveBeenCalled();
  mocks.request.mockRejectedValue(new Error("assignment_boundary_cancelled_order"));
  await expect(saveRouteOrderConfirmation("synthetic-company","기사",[])).rejects.toThrow("assignment_boundary_cancelled_order");
  expect(mocks.request).toHaveBeenCalledTimes(1);
 });
 it.each(["delivery_route_stops","route_plan_customer_assignments","route_plan_confirmations"])("blocks direct writes to %s before transport",table=>{
  for(const method of ["POST","PATCH","DELETE"])expect(()=>assertAssignmentWriteAllowed(table+"?company_id=eq.synthetic-company",method)).toThrow("assignment_boundary_unsupported_writer");
  expect(()=>assertAssignmentWriteAllowed(table,"GET")).not.toThrow();
 });
 it("blocks unsupported legacy route/driver/import commands but allows the locked command",()=>{
  for(const rpc of ["write_route_plan_confirmation","confirm_delivery_route_import","reorder_driver_delivery_stops","undo_driver_route_stop","complete_driver_delivery_stops_atomic"])
   expect(()=>assertAssignmentWriteAllowed("rpc/"+rpc,"POST")).toThrow();
  expect(()=>assertAssignmentWriteAllowed("rpc/write_route_plan_confirmation_locked_09","POST")).not.toThrow();
 });
 it("preserves the legacy writer with the new switch off",async()=>{
  vi.stubEnv("ORDER_ASSIGNMENT_BOUNDARY_ENABLED","");
  await saveRouteOrderConfirmation("synthetic-company","기사",[]);
  expect(mocks.request.mock.calls[0][0]).toBe("rpc/write_route_plan_confirmation");
  expect(()=>assertAssignmentWriteAllowed("delivery_route_stops","PATCH")).not.toThrow();
 });
 it("cannot turn this candidate on in production, Preview or with a remote database",()=>{
  vi.stubEnv("NODE_ENV","production");expect(isolatedAssignmentBoundaryMode()).toBe(false);
  vi.stubEnv("NODE_ENV","test");vi.stubEnv("VERCEL_ENV","preview");expect(isolatedAssignmentBoundaryMode()).toBe(false);
  vi.stubEnv("VERCEL_ENV","");vi.stubEnv("SUPABASE_URL","https://synthetic.supabase.co");expect(isolatedAssignmentBoundaryMode()).toBe(false);
 });
});
