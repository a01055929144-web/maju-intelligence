import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ canManage: vi.fn(), readOrders: vi.fn(), getDocument: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect(path: string) { throw new Error(path); } }));
vi.mock("../components/customer-app-shell", () => ({
  CustomerAppShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../components/business-document-workspace", () => ({
  BusinessDocumentWorkspace: ({ initialDocument, initialMessage }: {
    initialDocument?: { documentNumber: string }; initialMessage: string;
  }) => <div>{initialDocument?.documentNumber || initialMessage}</div>,
}));
vi.mock("../lib/auth", () => ({
  getCustomerSession: async () => ({ companyId: "fixture-company" }),
  getAdminSession: async () => null,
  customerHasCapability: mocks.canManage,
  resolvePageCompanyId: (customer: { companyId: string }) => customer.companyId,
}));
vi.mock("../lib/business-documents", () => ({ getBusinessDocument: mocks.getDocument }));
vi.mock("../lib/pricing/store-order-sale-document", () => ({ readOrderSaleDocuments: mocks.readOrders }));

import BusinessDocumentsPage from "../app/operations/documents/page";

const orderId = "00000000-0000-4000-8000-000000000008";
const documentId = "00000000-0000-4000-8000-000000000007";
const page = (input: string) => BusinessDocumentsPage({
  searchParams: Promise.resolve({ orderId: input, companyId: "other-company" }),
});
beforeEach(() => {
  vi.resetAllMocks();
  mocks.canManage.mockReturnValue(true);
});

it("opens the document linked to the exact source order in the authenticated company", async () => {
  mocks.readOrders.mockResolvedValue(new Map([[orderId, { id: documentId }]]));
  mocks.getDocument.mockResolvedValue({ documentNumber: "SYN-S-01" });
  expect(renderToStaticMarkup(await page(orderId))).toContain("SYN-S-01");
  expect(mocks.readOrders).toHaveBeenCalledWith("fixture-company", [orderId]);
  expect(mocks.getDocument).toHaveBeenCalledWith("fixture-company", documentId);
});

it("shows a scoped missing result when no linked order exists", async () => {
  mocks.readOrders.mockResolvedValue(new Map());
  expect(renderToStaticMarkup(await page(orderId))).toContain("주문에 연결된 매출전표를 열지 못했습니다.");
  expect(mocks.getDocument).not.toHaveBeenCalled();
});

it("does not query malformed or unauthorized source orders", async () => {
  expect(renderToStaticMarkup(await page("invalid"))).toContain("주문 ID를 확인해 주세요.");
  mocks.canManage.mockReturnValue(false);
  await expect(page(orderId)).rejects.toThrow("/dashboard");
  expect(mocks.readOrders).not.toHaveBeenCalled();
});
