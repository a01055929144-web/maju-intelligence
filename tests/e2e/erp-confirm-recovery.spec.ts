import { expect, test } from "@playwright/test";

for (const state of ["confirmed", "draft", "unavailable", "failed-response"] as const) {
  test(`ERP resolves an interrupted confirmation for the same voucher (${state})`, async ({ page }) => {
    expect((await page.request.post("/api/customer/login", {
      data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
    })).ok()).toBeTruthy();

    const id = "00000000-0000-4000-8000-000000000006";
    const draft = {
      id, documentType: "purchase", documentNumber: "SYN-P-01", documentDate: "2026-12-09",
      status: "draft", partnerName: "합성 매입처", totalAmount: 22000,
      taxAmount: 2000, createdAt: "2026-12-09T00:00:00Z", lines: [],
    };
    const confirmed = { ...draft, status: "confirmed" };
    const calls: string[] = [];
    await page.route("**/api/inventory/documents/**", (route) => route.fulfill({ json: { status: [] } }));
    await page.route("**/api/business-documents**", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === "POST") {
        expect(url.pathname).toBe(`/api/business-documents/${id}/actions`);
        expect(request.postDataJSON().action).toBe("confirm");
        const first = !calls.includes("confirm");
        calls.push("confirm");
        if (!first) return route.fulfill({ json: { document: confirmed } });
        return state === "failed-response"
          ? route.fulfill({ status: 400, json: { message: "확정 후 상세 조회 실패" } })
          : route.abort();
      }
      if (url.pathname.endsWith("/" + id)) {
        if (!calls.length) return route.fulfill({ json: { document: draft } });
        const firstRead = !calls.includes("read");
        calls.push("read");
        if (state === "unavailable" && firstRead) return route.abort();
        return route.fulfill({ json: { document: state === "draft" ? draft : confirmed } });
      }
      expect(request.method()).toBe("GET");
      if (url.searchParams.get("mode") === "options") return route.fulfill({ json: {
        customers: [], suppliers: [], products: [], supplierProducts: [],
      } });
      return route.fulfill({ json: { items: [draft] } });
    });

    await page.goto("/operations/documents");
    await page.getByRole("button", { name: "열기", exact: true }).click();
    const confirm = page.getByRole("button", { name: "확정", exact: true });
    await confirm.click();
    if (state === "unavailable") {
      await expect(page.getByRole("alert").filter({ hasText: "같은 전표의 상태를 먼저 확인합니다" })).toBeVisible();
      expect(calls).toEqual(["confirm", "read"]);
      await confirm.click();
    }

    await expect(page.getByRole("button", { name: "수정 저장" })).toBeVisible();
    await expect(confirm).toHaveCount(0);
    expect(calls).toEqual(state === "draft" ? ["confirm", "read", "confirm"]
      : state === "unavailable" ? ["confirm", "read", "read"] : ["confirm", "read"]);
  });
}
