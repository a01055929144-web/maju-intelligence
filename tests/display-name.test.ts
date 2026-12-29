import { describe, expect, it } from "vitest";
import { resolveDisplayName } from "../lib/display-name";

describe("resolveDisplayName", () => {
  it("uses name, then login id, without exposing an email", () => {
    expect(resolveDisplayName({ loginId: "staff-17", name: " 김담당 " })).toBe("김담당");
    expect(resolveDisplayName({ loginId: "staff-17", name: "" })).toBe("staff-17");
    expect(resolveDisplayName({ loginId: "person@example.com", name: "person@example.com" })).toBe("이름 미등록");
  });
});
