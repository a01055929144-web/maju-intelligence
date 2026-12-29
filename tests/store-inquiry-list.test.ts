import { describe, expect, it } from "vitest";
import { openInquiries } from "../components/store-inquiry-list";

describe("직원 매장 문의 목록", () => {
  it("끝낸 문의는 빼고, 새 문의를 먼저(같은 상태는 최근 순)", () => {
    const row = (id: string, status: "new" | "contacted" | "closed", created_at: string) => ({ id, store_name: id, phoneMasked: "", preferred_time: null, interest: null, status, created_at });
    expect(openInquiries([row("a", "contacted", "2026-12-27T09:00:00Z"), row("b", "new", "2026-12-27T07:00:00Z"), row("c", "closed", "2026-12-27T10:00:00Z"), row("d", "new", "2026-12-27T08:00:00Z")]).map((item) => item.id)).toEqual(["d", "b", "a"]);
  });
});
