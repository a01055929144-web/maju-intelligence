import { expect, it } from "vitest";
import { documentExpiryNotice } from "../domains/pricing/document-expiry";

it("uses inclusive document dates for 7-day and 1-day expiry warnings", () => {
  expect(documentExpiryNotice("2026-12-07", "2026-11-30")).toMatchObject({ daysRemaining: 7, label: "7일 후 만료", level: "soon", endsFrom: "2026-12-08" });
  expect(documentExpiryNotice("2026-12-01", "2026-11-30")).toMatchObject({ daysRemaining: 1, label: "1일 후 만료", level: "tomorrow", endsFrom: "2026-12-02" });
  expect(documentExpiryNotice("2026-11-30", "2026-11-30")).toMatchObject({ daysRemaining: 0, label: "오늘 만료", level: "today", endsFrom: "2026-12-01" });
  expect(documentExpiryNotice("2026-11-29", "2026-11-30")?.level).toBe("expired");
});

it("rejects invalid dates and keeps distant documents active", () => {
  expect(documentExpiryNotice("2026-02-30", "2026-11-30")).toBeNull();
  expect(documentExpiryNotice("2026-12-08", "2026-11-30")?.level).toBe("active");
});
