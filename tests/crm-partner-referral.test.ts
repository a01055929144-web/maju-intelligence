import { describe, expect, it } from "vitest";
import { partnerReferralCrm } from "@/application/crm/partner-referral";
import type { ReferralRow } from "@/domains/partner/referral-display";

const row: ReferralRow = {
  id: "fixture", store_name: "합성 매장", category: "ads", source_company_id: "issuer", target_company_id: "recipient",
  status: "sent", consent_at: "2027-01-01T00:00:00Z", updated_at: "2027-01-01T00:00:00Z",
  due_at: "2027-01-02T00:00:00Z", assignee: "private-assignee", refused_at: null, relationship_ended_at: null,
};
const now = Date.parse("2027-01-02T00:00:01Z");
const map = (change: Partial<ReferralRow>) => partnerReferralCrm({ ...row, ...change }, "recipient", now);

describe("제휴 상담 → CRM", () => {
  it.each([
    ["sent", "new"], ["accepted", "in_progress"], ["contacted", "in_progress"], ["quoted", "in_progress"],
    ["first_trade", "done"], ["closed", "done"], ["rejected", "done"],
  ])("%s 단계와 연락 기한", (status, group) => {
    const item = map({ status })?.item;
    expect(item).toMatchObject({ kind: "partner-referral", stage: { group }, dueAt: group === "done" ? null : row.due_at });
    expect(item?.contactVisible).toBe(false);
  });

  it("수신사 밖의 행과 알 수 없는 상태·분야를 제외한다", () => {
    expect(map({ target_company_id: "other" })).toBeNull();
    expect(map({ source_company_id: "recipient" })).toBeNull();
    expect(map({ status: "unknown" })).toBeNull();
    expect(map({ category: "unknown" })).toBeNull();
  });

  it("상담 접수와 연락 기한을 구별하고 같은 시각의 최초 상태는 한 번만 보인다", () => {
    const summary = partnerReferralCrm(row, "recipient", Date.parse(row.due_at!));
    expect(summary?.item).toMatchObject({ title: "광고 제휴 상담", counterparty: row.store_name, stage: { group: "new", label: "보냄" }, dueAt: row.due_at });
    expect(summary?.events).toEqual([{ id: "fixture:request", at: row.consent_at, actor: "매장", kind: "상담 요청", memo: null }]);
    expect(map({ due_at: null })?.item.dueAt).toBeNull();
  });

  it("수락 후 서버가 허용한 경우에만 공개 여부를 주고 식별자·연락 원문을 복제하지 않는다", () => {
    const privateRow = { contact_phone: "synthetic-secret", store_key: "private-key", memo: "private-note" };
    expect(map(privateRow)?.item.contactVisible).toBe(false);
    const result = map({ ...privateRow, status: "accepted", updated_at: "2027-01-01T01:00:00Z" });
    expect(result?.item.contactVisible).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/private-|synthetic-secret|issuer|recipient/);
    expect(result?.events[0]).toEqual({ id: "fixture:change", memo: null, at: "2027-01-01T01:00:00Z", actor: "기록 없음", kind: "최근 변경 · 수락" });
  });

  it("첫 거래 뒤에도 종료와 거부는 구별하고 같은 시각의 종료·거부를 이중 기록하지 않는다", () => {
    const end = "2027-01-02T02:00:00Z";
    const closed = { status: "closed", relationship_ended_at: end, updated_at: "2027-01-02T02:00:01Z" };
    expect(map(closed)?.events[0].kind).toBe("종료");
    const refused = map({ ...closed, refused_at: end, contact_phone: "synthetic-secret" });
    expect(refused?.item).toMatchObject({ stage: { group: "done", label: "연락 거부" }, contactVisible: false, dueAt: null });
    expect(refused?.events).toEqual([
      { id: "fixture:change", at: end, actor: "기록 없음", kind: "연락 거부", memo: null },
      { id: "fixture:request", at: row.consent_at, actor: "매장", kind: "상담 요청", memo: null },
    ]);
    const sameTime = map({ ...closed, relationship_ended_at: row.consent_at });
    expect(sameTime?.events.map(e => e.id)).toEqual(["fixture:change", "fixture:request"]);
  });
});
