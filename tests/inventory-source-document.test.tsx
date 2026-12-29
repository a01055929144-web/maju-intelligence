import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  customer: vi.fn(),
  canManage: vi.fn(),
  getDocument: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error(path); },
}));
vi.mock("../components/customer-app-shell", () => ({
  CustomerAppShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../components/business-document-workspace", () => ({
  BusinessDocumentWorkspace: ({ initialDocument, initialMessage }: {
    initialDocument?: { documentNumber: string };
    initialMessage: string;
  }) => <div>{initialDocument?.documentNumber || initialMessage}</div>,
}));
vi.mock("../lib/auth", () => ({
  getCustomerSession: mocks.customer,
  getAdminSession: async () => null,
  customerHasCapability: mocks.canManage,
  resolvePageCompanyId: (customer: { companyId: string }) => customer.companyId,
}));
vi.mock("../lib/business-documents", () => ({ getBusinessDocument: mocks.getDocument }));

import BusinessDocumentsPage from "../app/operations/documents/page";
import { InventoryMovementSource } from "../components/inventory-workspace";

const companyId = "tenant-one";
const purchaseId = "00000000-0000-4000-8000-000000000006";
const saleId = "00000000-0000-4000-8000-000000000007";
const page = (documentId: string) => BusinessDocumentsPage({
  searchParams: Promise.resolve({ documentId }),
});

describe("inventory source document navigation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.customer.mockResolvedValue({ companyId });
    mocks.canManage.mockReturnValue(true);
  });

  it.each([
    [purchaseId, "PU-2026-000001"],
    [saleId, "SA-2026-000001"],
  ])("links movement %s to the exact document within the company", async (documentId, documentNumber) => {
    mocks.getDocument.mockResolvedValue({ documentNumber });
    const link = renderToStaticMarkup(<InventoryMovementSource companyId="" movement={{
      source_document_id: documentId, source_document_number_snapshot: documentNumber, reason: null,
    }} />);
    expect(link).toContain(`href="/operations/documents?documentId=${documentId}"`);
    expect(link).toContain(documentNumber);
    expect(renderToStaticMarkup(await page(documentId))).toContain(documentNumber);
    expect(mocks.getDocument).toHaveBeenCalledWith(companyId, documentId);
  });

  it("redirects a customer without sales access before reading the document", async () => {
    mocks.canManage.mockReturnValue(false);
    await expect(page(saleId)).rejects.toThrow("/dashboard");
    expect(mocks.getDocument).not.toHaveBeenCalled();
  });

  it("keeps a missing document in the scoped error state", async () => {
    mocks.getDocument.mockRejectedValue(new Error("foreign document"));
    const markup = renderToStaticMarkup(await BusinessDocumentsPage({
      searchParams: Promise.resolve({ documentId: saleId, companyId: "tenant-two" }),
    }));
    expect(markup).toContain("전표를 열지 못했습니다.");
    expect(markup).not.toContain("foreign document");
    expect(mocks.getDocument).toHaveBeenCalledWith(companyId, saleId);
  });

  it("opens a linked movement without a document number snapshot", async () => {
    mocks.getDocument.mockResolvedValue({ documentNumber: "SA-2026-000001" });
    const link = renderToStaticMarkup(<InventoryMovementSource companyId="" movement={{
      source_document_id: saleId, source_document_number_snapshot: null, reason: "합성 취소",
    }} />);
    expect(link).toContain(`href="/operations/documents?documentId=${saleId}"`);
    expect(link).toContain(">원전표 열기</a>");
    expect(renderToStaticMarkup(await page(saleId))).toContain("SA-2026-000001");
    expect(mocks.getDocument).toHaveBeenCalledWith(companyId, saleId);
  });

  it("leaves an unlinked stocktake movement as plain text", () => {
    const markup = renderToStaticMarkup(<InventoryMovementSource companyId="" movement={{
      source_document_id: null, source_document_number_snapshot: null, reason: "합성 실사",
    }} />);
    expect(markup).toBe("합성 실사");
    expect(markup).not.toContain("href");
  });
});
