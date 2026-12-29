import { describe, expect, it } from "vitest";
import { keepValidConflictChoices } from "../application/pricing/purchase-import-selection";
import type { PurchasePriceConflict } from "../domains/pricing/purchase-import";

const group = (key: string, rows: number[]) => ({ key, name: key, spec: "", unit: "", supplier: "", candidates: rows.map((rowNumber) => ({ rowNumber })) }) as unknown as PurchasePriceConflict;

describe("keepValidConflictChoices", () => {
  const prev = { a: "2", b: "hold", c: "9" };
  it("keeps every choice when nothing changed (mode toggle)", () => expect(keepValidConflictChoices(prev, [group("a", [2, 3]), group("b", [4, 5]), group("c", [9, 10])])).toEqual(prev));
  it("drops only the group that vanished (exclude toggle)", () => expect(keepValidConflictChoices(prev, [group("a", [2, 3]), group("b", [4, 5])])).toEqual({ a: "2", b: "hold" }));
  it("drops a choice whose chosen row is no longer a candidate, but keeps hold", () => expect(keepValidConflictChoices(prev, [group("a", [3, 4]), group("b", [4]), group("c", [9, 10])])).toEqual({ b: "hold", c: "9" }));
  it("ignores empty choices and unknown groups", () => expect(keepValidConflictChoices({ a: "", z: "1" }, [group("a", [2])])).toEqual({}));
});
