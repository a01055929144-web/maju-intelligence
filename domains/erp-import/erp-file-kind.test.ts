import { describe, expect, it } from "vitest";
import { erpFileKind } from "./erp-file-kind";

describe("erpFileKind", () => {
  it.each([["판매현황내역", "sales"], ["판매조회", "sales"], ["구매현황내역", "purchase"]] as const)("classifies %s", (name, kind) => {
    expect(erpFileKind([name])).toBe(kind);
  });
  it("requires a choice for unknown sheet names", () => expect(erpFileKind(["Sheet1"])).toBeNull());
  it("rejects mixed sales and purchase workbooks", () => expect(() => erpFileKind(["판매조회", "구매현황내역"])).toThrow("erp_file_kind_ambiguous"));
});
