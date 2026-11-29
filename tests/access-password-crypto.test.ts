import { describe, expect, it } from "vitest";
import { decryptAccessPassword, encryptAccessPassword } from "../lib/store/07-access-password-crypto";

const key = (n: number) => Buffer.alloc(32, n).toString("base64");
const env = { STORE_ACCESS_PASSWORD_KEYS: `k1:${key(1)},k2:${key(2)}`, STORE_ACCESS_PASSWORD_KEY_ID: "k2" } as unknown as NodeJS.ProcessEnv;
const profile = "10000000-0000-4000-8000-000000000001";

describe("CX-71 access password encryption", () => {
  it("round-trips and never leaves the plain text in the envelope", () => {
    const envelope = encryptAccessPassword("7391#", profile, env);
    expect(envelope).toMatchObject({ v: 1, k: "k2" });
    expect(JSON.stringify(envelope)).not.toContain("7391");
    expect(decryptAccessPassword(envelope, profile, env)).toBe("7391#");
    expect(encryptAccessPassword("7391#", profile, env).ct).not.toBe(envelope.ct);
  });
  it("is bound to the store profile and the key, and rejects tampering", () => {
    const envelope = encryptAccessPassword("1234", profile, env);
    expect(() => decryptAccessPassword(envelope, "10000000-0000-4000-8000-000000000002", env)).toThrow("access_password_decrypt_failed");
    expect(() => decryptAccessPassword({ ...envelope, ct: Buffer.from("x").toString("base64") }, profile, env)).toThrow();
    expect(() => decryptAccessPassword({ ...envelope, k: "k1" }, profile, env)).toThrow();
  });
  it("still opens older keys after the current key rotates", () => {
    const old = encryptAccessPassword("9", profile, { ...env, STORE_ACCESS_PASSWORD_KEY_ID: "k1" } as NodeJS.ProcessEnv);
    expect(old.k).toBe("k1");
    expect(decryptAccessPassword(old, profile, env)).toBe("9");
  });
  it("fails closed without a usable key instead of storing plain text", () => {
    expect(() => encryptAccessPassword("1234", profile, {} as NodeJS.ProcessEnv)).toThrow("access_password_key_missing");
    expect(() => encryptAccessPassword("1234", profile, { STORE_ACCESS_PASSWORD_KEYS: "k1:short" } as unknown as NodeJS.ProcessEnv)).toThrow("access_password_key_missing");
    expect(() => encryptAccessPassword("", profile, env)).toThrow("access_password_invalid");
    expect(() => decryptAccessPassword(encryptAccessPassword("1", profile, env), profile, {} as NodeJS.ProcessEnv)).toThrow("access_password_decrypt_failed");
  });
});
