import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { requestPermitLeadConversion } from "@/components/permit-leads-view";
import type { PermitLeadItem } from "@/lib/store";

// 브라우저 기본 창(window.prompt·alert·confirm)은 디자인 규칙 밖이고, 브라우저가 "더 표시 안 함"을 붙이면 조용히 막힌다.
// 화면 안 창(useConfirm·usePrompt)만 쓴다. 꼭 동기식이어야 하는 곳은 바로 윗줄에 shared-ui-exception 사유를 적는다.
// 매입가 화면은 열린 PR(#1917)이 같은 파일을 고치는 중이라 병합 뒤 따로 바꾼다.
const PENDING = new Set(["components/purchase-cost-workspace.tsx"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("화면 안 확인·입력 창", () => {
  it("새 브라우저 기본 창을 만들지 않는다", () => {
    const offenders = ["app", "components", "lib"].flatMap(sourceFiles).filter((path) => !PENDING.has(path)).flatMap((path) => {
      const lines = readFileSync(path, "utf8").split("\n");
      return lines.flatMap((line, index) => /window\.(prompt|alert|confirm)\(/.test(line) && !/^(\/\/|\*|\/\*)/.test(line.trim()) && !(lines[index - 1] || "").includes("shared-ui-exception:") ? [`${path}:${index + 1}`] : []);
    });
    expect(offenders).toEqual([]);
  });

  describe("리드 → 거래처 전환 담당자 확인", () => {
    afterEach(() => vi.unstubAllGlobals());
    const lead = { id: "lead-1", businessName: "시험 매장" } as PermitLeadItem;
    const preview = { recommendation: { assignedStaffName: "권역 담당", assignedStaffMemberId: "staff-territory", territoryId: "t-1" }, leadStaff: { staffName: "영업 담당", staffMemberId: "staff-lead" } };

    function stubFetch() {
      const posts: unknown[] = [];
      vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") { posts.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ customerId: "c-1" }), { status: 200 }); }
        return new Response(JSON.stringify(preview), { status: 200 });
      }));
      return posts;
    }

    it("권역 담당자를 고르면 권역 담당자로 전환한다", async () => {
      const posts = stubFetch();
      const confirm = vi.fn(async () => true);
      const result = await requestPermitLeadConversion(lead, confirm);
      expect(result.ok).toBe(true);
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm.mock.calls[0]).toEqual([expect.objectContaining({ title: "거래처 담당자 선택", confirmLabel: "권역 담당자(권역 담당)로 전환" })]);
      expect(posts).toEqual([expect.objectContaining({ assignedStaffMemberId: "staff-territory" })]);
    });

    it("영업 담당자를 고르면 영업 담당자로, 둘 다 취소하면 전환하지 않는다", async () => {
      const posts = stubFetch();
      expect((await requestPermitLeadConversion(lead, vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true))).ok).toBe(true);
      expect(posts).toEqual([expect.objectContaining({ assignedStaffMemberId: "staff-lead" })]);
      const cancelled = await requestPermitLeadConversion(lead, vi.fn(async () => false));
      expect(cancelled).toEqual({ ok: false, message: "전환을 취소했습니다." });
      expect(posts).toHaveLength(1);
    });
  });
});
