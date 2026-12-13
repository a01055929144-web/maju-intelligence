import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../lib/store/public-owner-test-mode", () => ({ publicOwnerTestAccessAllowed: () => true }));
import { supabaseRequest } from "../lib/store/00-core";
describe("assignment boundary rejects before HTTP transport", () => {
 const fetchMock=vi.fn();
 beforeEach(()=>{
  vi.stubEnv("NODE_ENV","test");vi.stubEnv("VERCEL_ENV","");vi.stubEnv("SUPABASE_URL","http://127.0.0.1:54321");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","synthetic-only");
  vi.stubEnv("ORDER_ASSIGNMENT_BOUNDARY_ENABLED","true");vi.stubEnv("ORDER_ASSIGNMENT_BOUNDARY_COMPANY_IDS","synthetic-company");
  fetchMock.mockReset().mockImplementation(async()=>new Response("{}",{status:200}));
  vi.stubGlobal("fetch",fetchMock);
 });
 afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
 it.each(["delivery_route_stops","route_plan_customer_assignments","route_plan_confirmations"])("sends zero requests for direct writes to %s",async path=>{
  for(const method of ["POST","PATCH","DELETE"])await expect(supabaseRequest(path+"?company_id=eq.synthetic-company",{method})).rejects.toThrow("assignment_boundary_unsupported_writer");
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it.each(["write_route_plan_confirmation","confirm_delivery_route_import","reorder_driver_delivery_stops","undo_driver_route_stop","complete_driver_delivery_stops_atomic"])("sends zero requests for unsupported RPC %s",async rpc=>{
  await expect(supabaseRequest("rpc/"+rpc,{method:"POST"})).rejects.toThrow("assignment_boundary_unsupported_writer");
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it("allows one locked RPC request and preserves the legacy RPC when isolated switch is OFF",async()=>{
  await supabaseRequest("rpc/write_route_plan_confirmation_locked_09",{method:"POST",body:"{}"});
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:54321/rest/v1/rpc/write_route_plan_confirmation_locked_09");
  fetchMock.mockClear();vi.stubEnv("ORDER_ASSIGNMENT_BOUNDARY_ENABLED","");
  await supabaseRequest("rpc/write_route_plan_confirmation",{method:"POST",body:"{}"});
  expect(fetchMock).toHaveBeenCalledTimes(1);
 });
});
