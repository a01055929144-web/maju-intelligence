import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/place-links", () => ({
  resolveKakaoPlace: vi.fn(async () => null),
  resolvePlaceLinks: vi.fn(async () => ({
    checkedAt: null, enrichedIndustry: "", enrichedPhone: "", googleMapUrl: "", kakaoPlaceUrl: "", naverPlaceUrl: ""
  }))
}));

import { convertPermitLeadToCustomer, saveAnalysis, upsertCustomerMaster } from "../lib/store";
import { createBusinessPartner } from "../lib/business-partners";

type RequestCall = { body: unknown; method: string; path: string };
const calls: RequestCall[] = [];
let existingCustomer = false;
let failNormalizedSave = false;
let failReportSave = false;
let duplicateImportCustomer = false;
const originalEnv = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY, atomic: process.env.CUSTOMER_IMPORT_ATOMIC_RPC_ENABLED };
let rpcFailures = 0;
let existingBranch: { customer_name: string; address: string } | null = null;

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}

function importStatuses() {
  return calls.filter(call => call.path.startsWith("customer_imports") && ["POST", "PATCH"].includes(call.method))
    .map(call => Array.isArray(call.body) ? call.body[0]?.status : (call.body as Record<string, unknown>)?.status);
}

beforeAll(() => {
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace("/rest/v1/", "") + url.search;
    const method = init?.method || "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ body, method, path });

    if (method === "GET" && path.startsWith("normalized_customers?select=id&company_id=eq.company-1&import_id=eq.")) {
      return json([{ id: "customer-1" }]);
    }
    if (method === "POST" && path === "lead_actions?select=id") return json([{ id: "synthetic-action" }], 201);
    if (path === "rpc/link_customer_lead_v2") return new Response("synthetic failure", { status: 400 });
    if (method === "GET" && path.startsWith("business_permit_leads?select=*&id=eq.synthetic-lead&company_id=eq.company-1")) {
      return json([{ id: "synthetic-lead", company_id: "company-1", business_name: "합성 전환", status: "신규" }]);
    }
    if (method === "POST" && path === "uploaded_files") return json([{ id: "file-1" }], 201);
    if (method === "POST" && path === "customer_imports") return json([{ id: "import-1" }], 201);
    if (method === "POST" && path === "rpc/save_customer_import_atomic_draft") {
      if (rpcFailures-- > 0) return new Response("temporary", { status: 503 });
      return json([{ import_id: body.p_import_id, status: "completed", row_count: body.p_customers.length, error_message: null }]);
    }
    if (method === "GET" && path.startsWith("customer_imports?select=uploaded_file_id")) return json([{ uploaded_file_id: "file-atomic" }]);
    if (method === "PATCH" && path.startsWith("customer_imports?")) return new Response(null, { status: 204 });
    if (method === "POST" && path.startsWith("normalized_customers?")) {
      return failNormalizedSave ? new Response("save failed", { status: 500 }) : json([{ id: "customer-1", customer_name: "테스트 거래처", address: "서울" }], 201);
    }
    if (method === "POST" && path === "ai_reports") return failReportSave ? new Response("report failed", { status: 500 }) : json([{ id: "report-1" }], 201);
    if (existingBranch && method === "GET" && path.startsWith("normalized_customers?select=id,customer_name,address,normalized_key")) {
      return json([{ id: "branch-1", ...existingBranch, normalized_key: "1234567890" }]);
    }
    if (existingBranch && method === "GET" && path.startsWith("normalized_customers?select=id,updated_at")) {
      return json(path.includes("normalized_key=eq.1234567890&") ? [{ id: "branch-1", updated_at: null, delivery_manager: null, assigned_staff_member_id: null, ...existingBranch }] : []);
    }
    if (method === "GET" && path.startsWith("normalized_customers?select=id,customer_name,address,normalized_key")) {
      return json(duplicateImportCustomer ? [{ id: "existing-1", customer_name: "테스트 거래처", address: "부산", normalized_key: "different" }] : []);
    }
    if (method === "GET" && path.startsWith("normalized_customers?select=id,updated_at")) {
      return json(existingCustomer ? [{ id: "customer-1", updated_at: null, delivery_manager: null, assigned_staff_member_id: null }] : []);
    }
    return json([]);
  }));
});

beforeEach(() => {
  calls.length = 0;
  existingCustomer = false;
  failNormalizedSave = false;
  failReportSave = false;
  duplicateImportCustomer = false;
  rpcFailures = 0;
  existingBranch = null;
  process.env.CUSTOMER_IMPORT_ATOMIC_RPC_ENABLED = "false";
});

afterAll(() => {
  if (originalEnv.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = originalEnv.url;
  if (originalEnv.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = originalEnv.key;
  if (originalEnv.atomic === undefined) delete process.env.CUSTOMER_IMPORT_ATOMIC_RPC_ENABLED; else process.env.CUSTOMER_IMPORT_ATOMIC_RPC_ENABLED = originalEnv.atomic;
  vi.unstubAllGlobals();
});

describe("customer import history status", () => {
  it.each([false, true])("저장 완료 뒤 한 번 연결하며 연결 실패를 격리한다 (atomic=%s)", async atomic => {
    vi.stubEnv("FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS", "company-1");
    vi.stubEnv("CUSTOMER_IMPORT_ATOMIC_RPC_ENABLED", String(atomic));
    try {
      const result = await saveAnalysis([{ companyName: "합성", customerName: "가상 거래처", region: "서울", address: "서울",
        industry: "한식", monthlyRevenue: 1, lastOrderDays: 1, visitCount: 1, deliveryKm: 1 }], "합성", {
        companyId: "company-1", uploadType: "customer-master"
      });
      expect(result.persisted).toBe(true);
      expect(calls.filter(call => call.path === "rpc/link_customer_lead_v2").map(call => call.body))
        .toEqual([{ p_company: "company-1", p_customer: "customer-1" }]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("신규 단건 연결 오류 시에도 저장 성공을 유지한다", async () => {
    vi.stubEnv("FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS", "company-1");
    try {
      const result = await upsertCustomerMaster({ customerName: "합성 거래처", address: "서울" }, "company-1");
      expect(result.persisted).toBe(true);
      expect(calls.filter(call => call.path === "rpc/link_customer_lead_v2")).toHaveLength(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("관리자 거래처 등록도 저장 뒤 1회만 연결한다", async () => {
    vi.stubEnv("FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS", "company-1");
    try {
      const result = await createBusinessPartner("company-1", {
        partnerType: "customer", displayName: "합성 거래처", representativeName: "합성 담당", phone: "000-0000-0000",
        address: "서울", businessStatus: "active", businessNumber: "0000000000", businessEntityType: "individual", taxInvoiceEmail: "fixture@example.test"
      });
      expect(result.id).toBe("customer-1");
      expect(calls.filter(call => call.path === "rpc/link_customer_lead_v2")).toHaveLength(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("리드 전환은 원본 연결 후 v2를 한 번 호출한다", async () => {
    vi.stubEnv("FEATURE_CUSTOMER_LEAD_LINK_COMPANY_IDS", "company-1");
    try {
      const result = await convertPermitLeadToCustomer("company-1", "synthetic-lead");
      expect(result.customerId).toBe("customer-1");
      const patch = calls.findIndex(call => call.method === "PATCH" && call.path.startsWith("business_permit_leads?id=eq.synthetic-lead"));
      expect(patch).toBeGreaterThanOrEqual(0);
      expect(calls.filter(call => call.path === "rpc/link_customer_lead_v2")).toHaveLength(1);
      expect(calls.findIndex(call => call.path === "rpc/link_customer_lead_v2")).toBeGreaterThan(patch);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("moves a manual create from processing to completed after saving the customer", async () => {
    const result = await upsertCustomerMaster({ customerName: "테스트 거래처", address: "서울" }, "company-1");
    expect(result.persisted).toBe(true);
    expect(importStatuses()).toEqual(["processing", "completed"]);
  });

  it("stores business identity fields and separates a sub-business normalized key", async () => {
    await upsertCustomerMaster({
      customerName: "합성 지점",
      address: "서울",
      businessName: "합성 주식회사",
      businessNumber: "1234567890",
      subBusinessNumber: "0002",
      businessEntityType: "corporation",
      corporateRegistrationNumber: "123456-7890123"
    }, "company-1");

    const save = calls.find((call) => call.method === "POST" && call.path.startsWith("normalized_customers?"));
    expect((save?.body as Array<Record<string, unknown>>)[0]).toMatchObject({
      business_name: "합성 주식회사",
      business_registration_number: "1234567890",
      sub_business_number: "0002",
      business_entity_type: "corporation",
      corporate_registration_number: "1234567890123",
      normalized_key: "1234567890-0002"
    });
  });

  it("CX-145: a new registration that matches an existing customer is reported, not overwritten", async () => {
    existingCustomer = true;
    const result = await upsertCustomerMaster({ customerName: "테스트 거래처", businessNumber: "1234567890" }, "company-1", {}, { createOnly: true });
    expect(result).toMatchObject({ persisted: false, alreadyRegistered: true, existingCustomerId: "customer-1" });
    expect(calls.some(call => call.path.startsWith("normalized_customers") && ["POST", "PATCH"].includes(call.method))).toBe(false);
    expect(importStatuses()).toEqual([]);
  });

  it("CX-145: an edit (without createOnly) still updates the existing customer", async () => {
    existingCustomer = true;
    const result = await upsertCustomerMaster({ customerName: "테스트 거래처", address: "서울" }, "company-1");
    expect(result.persisted).toBe(true);
  });

  it("moves a failed manual update from processing to failed", async () => {
    existingCustomer = true;
    failNormalizedSave = true;
    await expect(upsertCustomerMaster({ customerName: "테스트 거래처", address: "서울" }, "company-1")).rejects.toThrow("save failed");
    expect(importStatuses()).toEqual(["processing", "failed"]);
  });

  it("같은 사업자번호 두 지점을 한 요청 안에서 서로 다른 키로 저장한다", async () => {
    const rows = ["합성 가점", "합성 나점"].map((customerName) => ({
      companyName: "합성", customerName, region: "합성", address: customerName,
      industry: "합성", monthlyRevenue: 0, lastOrderDays: 0, visitCount: 0, deliveryKm: 0,
    }));
    const result = await saveAnalysis(rows, "합성", {
      companyId: "company-1", uploadType: "customer-master",
      rawRows: rows.map(() => ({ 사업자등록번호: "0000000000" })),
      columnMapping: { businessRegistrationNumber: "사업자등록번호" },
    });
    expect(result.persisted).toBe(true);
    const writes = calls.filter(call => call.method === "POST" && call.path.startsWith("normalized_customers?"));
    expect(writes).toHaveLength(1);
    const batch = writes[0].body as Array<{ normalized_key: string; customer_name: string; business_registration_number: string }>;
    expect(batch.map(row => row.customer_name)).toEqual(rows.map(row => row.customerName));
    expect(batch.map(row => row.business_registration_number)).toEqual(["0000000000", "0000000000"]);
    expect(new Set(batch.map(row => row.normalized_key)).size).toBe(2);
    expect(importStatuses()).toEqual(["processing", "completed"]);
  });

  // 12/30 대표: 같은 사업자번호로 층·홀/주방·계산서 분리 거래처를 쓴다. 이미 있는 거래처를 덮어쓰지 않는다.
  it("12/30: 같은 사업자번호·다른 주소 거래처를 업로드하면 기존 거래처를 덮어쓰지 않고 새로 저장한다", async () => {
    existingBranch = { customer_name: "합성 식당", address: "합성시 1층" };
    const rows = [{ companyName: "합성", customerName: "합성 식당", region: "합성", address: "합성시 2층", industry: "합성", monthlyRevenue: 0, lastOrderDays: 0, visitCount: 0, deliveryKm: 0 }];
    const result = await saveAnalysis(rows, "합성", {
      companyId: "company-1", uploadType: "customer-master",
      rawRows: [{ 사업자등록번호: "1234567890" }],
      columnMapping: { businessRegistrationNumber: "사업자등록번호" },
    });
    expect(result.persisted).toBe(true);
    const batch = calls.find(call => call.method === "POST" && call.path.startsWith("normalized_customers?"))?.body as Array<{ normalized_key: string }>;
    expect(batch).toHaveLength(1);
    expect(batch[0].normalized_key).not.toBe("1234567890");
  });

  it("12/30: 같은 사업자번호·같은 상호·같은 주소면 기존 거래처를 갱신한다", async () => {
    existingBranch = { customer_name: "합성 식당", address: "합성시 1층" };
    const rows = [{ companyName: "합성", customerName: "합성 식당", region: "합성", address: "합성시 1층", industry: "합성", monthlyRevenue: 0, lastOrderDays: 0, visitCount: 0, deliveryKm: 0 }];
    await saveAnalysis(rows, "합성", {
      companyId: "company-1", uploadType: "customer-master",
      rawRows: [{ 사업자등록번호: "1234567890" }],
      columnMapping: { businessRegistrationNumber: "사업자등록번호" },
    });
    const batch = calls.find(call => call.method === "POST" && call.path.startsWith("normalized_customers?"))?.body as Array<{ normalized_key: string }>;
    expect(batch[0].normalized_key).toBe("1234567890");
  });

  it("12/30: 신규 등록에서 같은 사업자번호의 다른 곳(홀/주방)은 새 거래처로 저장한다", async () => {
    existingBranch = { customer_name: "합성 반점", address: "합성시 105" };
    const result = await upsertCustomerMaster({ customerName: "합성 반점(주방)", address: "합성시 105", businessNumber: "1234567890" }, "company-1", {}, { createOnly: true });
    expect(result).toMatchObject({ persisted: true });
    const save = calls.find((call) => call.method === "POST" && call.path.startsWith("normalized_customers?"));
    expect((save?.body as Array<Record<string, unknown>>)[0].normalized_key).not.toBe("1234567890");
  });

  it("moves a successful Excel import from processing to completed", async () => {
    const result = await saveAnalysis([{ companyName: "테스트", customerName: "테스트 거래처", region: "서울", address: "서울",
      industry: "한식", monthlyRevenue: 1, lastOrderDays: 1, visitCount: 1, deliveryKm: 1 }], "테스트", {
      companyId: "company-1", uploadType: "customer-master"
    });
    expect(result.persisted).toBe(true);
    expect(importStatuses()).toEqual(["processing", "completed"]);
  });

  it("moves an Excel batch failure from processing to failed", async () => {
    failNormalizedSave = true;
    const result = await saveAnalysis([{ companyName: "테스트", customerName: "테스트 거래처", region: "서울", address: "서울",
      industry: "한식", monthlyRevenue: 1, lastOrderDays: 1, visitCount: 1, deliveryKm: 1 }], "테스트", {
      companyId: "company-1", uploadType: "customer-master"
    });
    expect(result.persisted).toBe(false);
    expect(result.pipeline.normalizedBatchFailures).toHaveLength(1);
    expect(importStatuses()).toEqual(["processing", "failed"]);
  });

  it("uses the atomic RPC behind the default-off flag and retries the same request ID", async () => {
    process.env.CUSTOMER_IMPORT_ATOMIC_RPC_ENABLED = "true";
    rpcFailures = 1;
    const result = await saveAnalysis([{ companyName: "테스트", customerName: "테스트 거래처", region: "서울", address: "서울",
      industry: "한식", monthlyRevenue: 1, lastOrderDays: 1, visitCount: 1, deliveryKm: 1 }], "테스트", {
      companyId: "company-1", uploadType: "customer-master"
    });
    const rpcCalls = calls.filter(call => call.path === "rpc/save_customer_import_atomic_draft");
    expect(result.persisted).toBe(true);
    expect(result.uploadedFileId).toBe("file-atomic");
    expect(rpcCalls).toHaveLength(2);
    expect(rpcCalls[0].body).toEqual(rpcCalls[1].body);
    expect((rpcCalls[0].body as { p_customers: Array<Record<string, unknown>> }).p_customers[0]).not.toHaveProperty("company_id");
    expect(calls.some(call => call.method === "POST" && call.path === "customer_imports")).toBe(false);
  });

  it("returns a no-op without import history when every row is filtered as a duplicate", async () => {
    process.env.CUSTOMER_IMPORT_ATOMIC_RPC_ENABLED = "true";
    duplicateImportCustomer = true;
    const result = await saveAnalysis([{ companyName: "테스트", customerName: "테스트 거래처", region: "서울", address: "서울",
      industry: "한식", monthlyRevenue: 1, lastOrderDays: 1, visitCount: 1, deliveryKm: 1 }], "테스트", {
      companyId: "company-1", uploadType: "customer-master"
    });
    expect(result.persisted).toBe(false);
    expect(result.importId).toBeUndefined();
    expect(calls.some(call => call.path === "rpc/save_customer_import_atomic_draft")).toBe(false);
  });

  it("keeps an atomic customer save successful when report post-processing fails", async () => {
    process.env.CUSTOMER_IMPORT_ATOMIC_RPC_ENABLED = "true";
    failReportSave = true;
    const result = await saveAnalysis([{ companyName: "테스트", customerName: "테스트 거래처", region: "서울", address: "서울",
      industry: "한식", monthlyRevenue: 1, lastOrderDays: 1, visitCount: 1, deliveryKm: 1 }], "테스트", {
      companyId: "company-1", uploadType: "customer-master"
    });
    expect(result.persisted).toBe(true);
    expect(result.pipeline.postProcessingWarning).toContain("거래처 저장은 완료");
    expect(result.pipeline.postProcessingWarning).not.toContain("report failed");
  });
});
