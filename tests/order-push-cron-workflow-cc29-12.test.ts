import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(".github/workflows/order-push-cron.yml", "utf8");

describe("CC29-12 order push cron workflow", () => {
  it("runs every 5 minutes and can be started by hand", () => {
    expect(workflow).toContain('cron: "*/5 * * * *"');
    expect(workflow).toContain("workflow_dispatch");
  });
  it("uses only the ORDER_PUSH_CRON_SECRET secret, as an env var, and calls the order-push endpoint", () => {
    expect(workflow.match(/secrets\./g)).toHaveLength(1);
    expect(workflow).toContain("secrets.ORDER_PUSH_CRON_SECRET");
    expect(workflow).not.toContain("secrets.CRON_SECRET");
    expect(workflow).toContain("https://maju-intelligence.vercel.app/api/cron/order-push");
  });
  it("never prints the response body or the secret and fails on non-2xx", () => {
    expect(workflow).toContain("--output /dev/null");
    // 값(변수 전개)을 출력하는 줄이 없어야 한다. "ORDER_PUSH_CRON_SECRET is not set" 같은 이름만 말하는 문구는 괜찮다.
    expect(workflow).not.toMatch(/echo[^\n]*\$\{?ORDER_PUSH_CRON_SECRET/);
    expect(workflow).not.toContain("--verbose");
    expect(workflow).not.toContain("set -x");
    expect(workflow).toMatch(/2\?\?\) exit 0/);
    expect(workflow).toMatch(/\*\) exit 1/);
  });
  it("skips quietly while the secret is not set (activation is a separate step)", () => {
    expect(workflow).toContain('if [ -z "$ORDER_PUSH_CRON_SECRET" ]');
  });
});
