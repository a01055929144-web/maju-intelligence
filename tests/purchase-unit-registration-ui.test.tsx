import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PurchaseUnitChecks } from "../components/purchase-import/purchase-unit-checks";

it("같은 상품·매입 단위는 한 번만 등록하고 원본 행과 누락 사유를 유지한다", () => {
  const row = { rowNumber: 2, productId: "a", name: "합성 감자", purchaseUnit: "BOX", salesUnit: "개" };
  const html = renderToStaticMarkup(<PurchaseUnitChecks companyId="synthetic" rows={[
    row, { ...row, rowNumber: 4, purchaseUnit: " box " }, { ...row, rowNumber: 5, productId: "b" },
    { ...row, rowNumber: 6, purchaseUnit: "미기재" }, { ...row, rowNumber: 7, salesUnit: "미지정" },
  ]} />);
  expect(html).toContain("원본 2, 4행");
  expect(html.match(/>환산 등록</g)).toHaveLength(2);
  expect(html).toContain("매입 단위 입력 필요");
  expect(html).toContain("판매 단위 입력 필요");
});
