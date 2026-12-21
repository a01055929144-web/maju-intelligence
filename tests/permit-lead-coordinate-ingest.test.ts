import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchRecentSeoulRestaurantRows } from "../lib/seoul-restaurant";
import { ingestPermitLeadRows } from "../lib/store";

const address = "서울 강남구 합성로 1";
const point = { latitude: 37.5, longitude: 127 };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("public permit lead coordinates", () => {
  it.each(["gov_restaurant_api", "seoul_opendata_api"])(
    "stores valid pairs, leaves rejected inserts unlocated and preserves existing coordinates for %s",
    async (source) => {
      vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role");
      const inserts: Array<Record<string, unknown>> = [];
      const patches = new Map<string, Record<string, unknown>>();
      const previous = { latitude: 37.51, longitude: 127.01 };
      const invalid = { latitude: 80, longitude: 1 };
      const empty = { latitude: null, longitude: null };
      const stored = new Map<string, { latitude: number | null; longitude: number | null }>([
        ["existing-rejected", previous],
        ["existing-valid", previous],
        ["existing-repair", invalid],
        ["existing-clear", invalid],
        ["existing-race", empty]
      ]);
      vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const table = url.pathname.split("/").at(-1);
        if (table === "companies" && url.searchParams.get("select") === "origin_address") {
          return Response.json([{ origin_address: address }]);
        }
        if (table === "business_permit_lead_source_records" && !init?.method) {
          return Response.json([...stored.keys()].map((id) => ({ lead_id: id, source, source_record_key: "source:" + id.replace("-", "") })));
        }
        if (table === "business_permit_leads") {
          if (init?.method === "POST") {
            const rows = JSON.parse(String(init.body)) as Array<Record<string, unknown>>;
            inserts.push(...rows);
            return Response.json(rows.map((_, index) => ({ id: "insert-" + index })));
          }
          if (init?.method === "PATCH") {
            const id = url.searchParams.get("id")?.slice(3) || "";
            const conditional = url.searchParams.get("select") === "id";
            if (conditional) {
              if (id === "existing-race") stored.set(id, previous);
              const current = stored.get(id)!;
              const matches = (value: number | null, field: string) =>
                url.searchParams.get(field) === (value === null ? "is.null" : "eq." + value);
              if (!matches(current.latitude, "latitude") || !matches(current.longitude, "longitude")) {
                return Response.json([]);
              }
            }
            patches.set(id, JSON.parse(String(init.body)));
            return conditional ? Response.json([{ id }]) : new Response(null, { status: 204 });
          }
          return Response.json([...stored].map(([id, coords]) => ({
            id, business_name: id, address, source_list: [source], ...coords
          })));
        }
        return Response.json([]);
      });

      const result = await ingestPermitLeadRows("company-test", [
        { businessName: "합성 신규 유효", address, ...point },
        { businessName: "합성 신규 범위 밖", address, latitude: 1, longitude: 136 },
        { businessName: "합성 신규 한쪽만", address, latitude: 37.5 },
        { businessName: "합성 신규 공란", address },
        { businessName: "합성 기존 무효", address, sourceRecordKey: "existing-rejected", ...(source === "gov_restaurant_api" ? {} : { latitude: 80, longitude: 1 }) },
        { businessName: "합성 기존 유효", address, sourceRecordKey: "existing-valid", ...point },
        { businessName: "합성 기존 복구", address, sourceRecordKey: "existing-repair", ...point },
        { businessName: "합성 기존 정리", address, sourceRecordKey: "existing-clear", latitude: 37.5 },
        { businessName: "합성 보강 동시 쓰기", address, sourceRecordKey: "existing-race", ...point }
      ], { source });

      expect(result).toMatchObject({ inserted: 4, updated: 5 });
      expect(inserts).toMatchObject([
        point,
        { latitude: null, longitude: null },
        { latitude: null, longitude: null },
        { latitude: null, longitude: null }
      ]);
      expect(patches.get("existing-rejected")).toMatchObject({ business_name: "합성 기존 무효" });
      expect(patches.get("existing-valid")).toMatchObject({ business_name: "합성 기존 유효" });
      expect(patches.get("existing-race")).toMatchObject({ business_name: "합성 보강 동시 쓰기" });
      for (const id of ["existing-rejected", "existing-valid", "existing-race"]) {
        expect(patches.get(id)).not.toHaveProperty("latitude");
        expect(patches.get(id)).not.toHaveProperty("longitude");
      }
      expect(patches.get("existing-repair")).toMatchObject(point);
      expect(patches.get("existing-clear")).toMatchObject(empty);
    }
  );

  it("converts valid Seoul TM coordinates and rejects empty, malformed, zero or out-of-range coordinates", async () => {
    vi.stubEnv("LEAD_SEOUL_SOURCE_ENABLED", "true");
    vi.stubEnv("SEOUL_OPENDATA_API_KEY", "test-seoul-key");
    const inputs = [
      { X: "200000", Y: "450000" },
      { X: " ", Y: "450000" },
      { X: "NaN", Y: "450000" },
      { X: "0", Y: "0" },
      { X: "9000000", Y: "9000000" }
    ];
    vi.stubGlobal("fetch", async () => Response.json({
      LOCALDATA_072404: { list_total_count: inputs.length, row: inputs.map((input) => ({ ...input, BPLCNM: "합성 매장" })) }
    }));

    const { rows } = await fetchRecentSeoulRestaurantRows(3, 1);
    expect(rows).toHaveLength(inputs.length);
    expect(rows[0].latitude).toBeCloseTo(37.55, 1);
    expect(rows[0].longitude).toBeCloseTo(127, 1);
    for (const row of rows.slice(1)) {
      expect(row.latitude).toBeUndefined();
      expect(row.longitude).toBeUndefined();
    }
  });
});
