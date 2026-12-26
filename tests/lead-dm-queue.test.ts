import { describe, expect, it } from "vitest";
import { dmQueueBlockReason, splitDmQueue } from "../domains/lead/dm-queue";

describe("DM 준비함 대상", () => {
  it("keeps only leads with an Instagram handle that are not blocked", () => {
    expect(dmQueueBlockReason({ id: "a", instagramUrl: "@cafe.abc", status: "신규 수집" })).toBeNull();
    expect(dmQueueBlockReason({ id: "b", instagramUrl: "", status: "신규 수집" })).toBe("no_instagram");
    expect(dmQueueBlockReason({ id: "c", instagramUrl: "@x_store", nextAction: "연락 금지", status: "제외" })).toBe("do_not_contact");
    expect(dmQueueBlockReason({ id: "d", instagramUrl: "@y_store", status: "거절" })).toBe("closed");
    const { ready, skipped } = splitDmQueue([
      { id: "a", instagramUrl: "https://www.instagram.com/cafe.abc/", status: "연락 완료" },
      { id: "b", instagramUrl: null, status: "신규 수집" }
    ]);
    expect(ready.map((lead) => lead.id)).toEqual(["a"]);
    expect(skipped).toEqual([{ lead: { id: "b", instagramUrl: null, status: "신규 수집" }, reason: "no_instagram" }]);
  });
});
