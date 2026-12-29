import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workspaceSource = readFileSync(
  new URL("../components/product-catalog-workspace.tsx", import.meta.url),
  "utf8",
);
const pageSource = readFileSync(
  new URL("../app/revenue/products/page.tsx", import.meta.url),
  "utf8",
);

describe("product import target selector", () => {
  it("opens only the master under the master flag", () => {
    expect(workspaceSource).not.toContain('name="import-target"');
    expect(workspaceSource).toContain('drawer === "master" && masterImportEnabled');
    expect(workspaceSource).toContain('drawer === "customer" && customerItemsEnabled && importTargetsEnabled');
    expect(workspaceSource).toContain('drawer === "supplier"');
  });

  it("keeps customer item imports off unless the server flag is explicitly true", () => {
    expect(pageSource).toContain(
      'importTargetsEnabled={isFeatureEnabled("PRODUCT_IMPORT_TARGETS", companyId)}',
    );
  });
});
