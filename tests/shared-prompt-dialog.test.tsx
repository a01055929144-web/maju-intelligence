import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConfirmDialog } from "../components/ui/confirm-dialog";

const read = (path: string) => readFileSync(path, "utf8");

describe("화면 안 입력 창(usePrompt)", () => {
  it("브라우저 입력·알림 창 대신 공용 입력 창을 쓴다", () => {
    for (const path of ["app/admin/accounts/managed-accounts-panel.tsx", "components/partners/partner-directory.tsx", "components/void-contact-button.tsx"]) {
      const source = read(path);
      expect(source).toContain("usePrompt()");
      expect(source).toContain("{promptDialog}");
      expect(source).not.toMatch(/window\.(prompt|alert)\(/);
    }
  });

  it("확인 창 버튼은 공용 Button이다(삭제 최종 확인은 빨강 채움)", () => {
    const source = read("components/ui/confirm-dialog.tsx");
    expect(source).not.toMatch(/<button\b/);
    expect(() => renderToStaticMarkup(<ConfirmDialog message="합성" onCancel={() => undefined} onConfirm={() => undefined} />)).not.toThrow();
  });
});
